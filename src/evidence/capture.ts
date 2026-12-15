import { createHash } from "node:crypto";
import type { Adapter } from "@/collector/types";
import type { CaptureRecipe, Change } from "@/db/schema";
import { getStorage } from "@/storage";
import { imageInfo, rejectImage } from "./image";
import { LookOnlyBrowser } from "./look-only";
import { PreviewFinder } from "./previews";
import { type EvidenceItem, saveEvidence } from "./save";

export const WIDTHS = [1280, 390] as const;

/** Only seeded test accounts may sign in for a capture. */
export function isTestAccount(email: string): boolean {
  return (
    /@([\w-]+\.)*(test|example|invalid|localhost)$/i.test(email) ||
    /@example\.(com|org|net)$/i.test(email)
  );
}

/** Why Showroom cannot capture this project, or undefined when it can. */
export function captureBlocker(
  recipe: CaptureRecipe | null | undefined,
): string | undefined {
  if (!recipe?.baseUrl && !recipe?.previews)
    return "the project has no capture recipe with the address of a running build or its preview deployments";
  if (!recipe.pages?.length) return "the capture recipe names no pages";
  const accounts = [
    recipe.signIn?.email,
    ...recipe.pages.map((p) => p.as),
  ].filter((e) => e !== undefined);
  if (!accounts.every(isTestAccount))
    return "a capture account is not a seeded test account";
  for (const [what, name] of [
    ["capture password", recipe.signIn?.passwordEnv],
    ["test-logins password", recipe.signIn?.testLogins?.passwordEnv],
    ["preview protection bypass", recipe.previews?.bypassEnv],
  ])
    if (name && !process.env[name])
      return `the ${what} (${name}) is not set here`;
  return undefined;
}

export const NO_BROWSER = "no browser where the gathering ran";

/**
 * Why a change has no picture, when this gathering could not look itself. A reason found by an
 * earlier run that did look (here, or carried from another machine) says more, so it stays.
 */
export function reasonNotSeen(
  earlier: string | null | undefined,
  blocker: string | undefined,
): string {
  const now = `No screenshots in the PR description, and Showroom did not capture this change: ${blocker ?? NO_BROWSER}.`;
  const neverLooked =
    !earlier ||
    earlier.includes(NO_BROWSER) ||
    /: (the project has no capture recipe|the capture recipe names no pages|a capture account is not|the .+ is not set here)/.test(
      earlier,
    );
  return neverLooked ? now : earlier;
}

export function pagesFor(recipe: CaptureRecipe, files: string[]) {
  return (recipe.pages ?? []).filter(
    (p) =>
      !p.files?.length ||
      p.files.some((prefix) => files.some((f) => f.startsWith(prefix))),
  );
}

const slugOf = (s: string) =>
  s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "home";

/**
 * Say on the label when a page looks exactly the same before and after the change, so nobody hunts
 * for a difference: the change then shows only in use. Returns whether every compared page is the same.
 */
export function markSameLooking(
  shots: { item: EvidenceItem; page: string; hash: string }[],
): boolean {
  let compared = 0;
  let same = 0;
  for (const after of shots.filter((s) => s.item.phase === "after")) {
    const before = shots.find(
      (s) => s.item.phase === "before" && s.page === after.page,
    );
    if (!before) continue;
    compared++;
    if (before.hash !== after.hash) continue;
    same++;
    for (const s of [before, after])
      s.item.label +=
        " (looks the same before and after; the change shows in use)";
  }
  return compared > 0 && same === compared;
}

type Place = { base: string } | { why: string };

/** Showroom's own screenshots: Playwright at 1280 and 390 wide, device scale 2, signed in as a seeded test account, look only. */
export const capture: Adapter = {
  name: "capture",
  label: "Own capture",
  phase: "enrich",
  async run(ctx) {
    const recipe = ctx.project.captureRecipe;
    const screens = [...ctx.saved.values()].filter((c) => c.kind === "screen");
    const blocker = captureBlocker(recipe);
    const browser =
      blocker || !recipe ? undefined : await LookOnlyBrowser.launch(recipe);
    if (!recipe || !browser) {
      // Captures made earlier, or carried here from another machine, stay as they are.
      const kept = await ctx.db.query.evidence.findMany({
        where: (e, { and, eq, inArray }) =>
          and(
            eq(e.origin, "capture"),
            inArray(
              e.changeId,
              screens.map((c) => c.id),
            ),
          ),
      });
      const have = new Set(kept.map((e) => e.changeId)).size;
      const why =
        blocker ?? "Playwright's Chromium is not installed where gathering ran";
      return {
        adapter: "capture",
        status: "partial",
        found: kept.length,
        summary: kept.length
          ? `No new capture (${why}); ${kept.length} screenshots Showroom took earlier are kept`
          : `No own capture: ${why}`,
        gaps:
          have < screens.length
            ? [
                {
                  what: `${screens.length - have} screen changes not captured by Showroom`,
                  why,
                  fix: blocker
                    ? "Add a capture recipe on the Projects screen; screenshots already in PRs are used meanwhile"
                    : "Run `pnpm collect` on a machine with Playwright, then `pnpm carry`",
                },
              ]
            : [],
        details: { blocker: why },
      };
    }
    const storage = await getStorage();
    const finder = recipe.previews
      ? new PreviewFinder(
          ctx.gh,
          `${ctx.owner}/${ctx.repo}`,
          recipe.previews.environment,
        )
      : undefined;
    /** Where to look at a change: its own preview builds, or the recipe's fixed addresses. */
    const placesFor = async (
      row: Change,
    ): Promise<{ before?: Place; after: Place }> => {
      if (!finder)
        return {
          before: recipe.beforeUrl ? { base: recipe.beforeUrl } : undefined,
          after: { base: recipe.baseUrl ?? "" },
        };
      const head = row.meta.headSha ?? row.sha ?? undefined;
      const after = await finder.forCommit(head);
      if ("why" in after) return { after };
      const broken = await browser.unusable(after.preview.url);
      if (broken) return { after: { why: broken } };
      const before = await finder
        .before(
          after.preview.sha,
          row.meta.baseSha ?? `${row.sha ?? head}^`,
          row.files.map((f) => f.path),
          (url) => browser.unusable(url),
        )
        .catch((e) => ({ why: e instanceof Error ? e.message : String(e) }));
      return {
        after: { base: after.preview.url },
        before: "why" in before ? before : { base: before.preview.url },
      };
    };

    const failures: string[] = [];
    const noBefore: string[] = [];
    const sameLooking: string[] = [];
    // With fixed addresses one shot serves every change that needs the page.
    type Shot = {
      key: string;
      url: string;
      width: number;
      height: number;
      hash: string;
    };
    const shots = new Map<string, Promise<Shot | { why: string }>>();
    const shoot = (
      phase: "before" | "after",
      base: string,
      page: NonNullable<CaptureRecipe["pages"]>[number],
      width: number,
      folder: string,
    ) => {
      const id = `${phase} ${base} ${page.path} ${page.as ?? ""} ${width}`;
      const done = shots.get(id);
      if (done) return done;
      const work = (async () => {
        const got = await browser.shoot(base, page, width);
        if ("why" in got) return got;
        const why = rejectImage(got.bytes);
        if (why) return { why };
        const info = imageInfo(got.bytes);
        const key = `projects/${ctx.project.slug}/release-${ctx.release.id}/${folder}capture-${phase}-${slugOf(page.name ?? page.path)}-${width}.png`;
        await storage.put(key, got.bytes, "image/png");
        return {
          key,
          url: got.url,
          width: info?.width ?? width,
          height: info?.height ?? 0,
          hash: createHash("sha256").update(got.bytes).digest("hex"),
        };
      })();
      shots.set(id, work);
      return work;
    };
    let captured = 0;
    ctx.captureWhy = new Map();
    try {
      for (const row of screens) {
        const pages = pagesFor(
          recipe,
          row.files.map((f) => f.path),
        );
        if (!pages.length) {
          ctx.captureWhy.set(
            row.sourceKey,
            "the capture recipe has no page for its files",
          );
          await saveEvidence(ctx.db, row.id, "capture:", []);
          continue;
        }
        ctx.log(`capture ${row.sourceKey}…`);
        const places = await placesFor(row).catch((e) => ({
          after: { why: e instanceof Error ? e.message : String(e) },
          before: undefined,
        }));
        const items: EvidenceItem[] = [];
        const compare: Parameters<typeof markSameLooking>[0] = [];
        const whys = new Set<string>();
        for (const phase of ["before", "after"] as const) {
          const place = places[phase];
          if (!place) continue;
          if ("why" in place) {
            if (phase === "after") whys.add(place.why);
            else noBefore.push(`${row.sourceKey}: ${place.why}`);
            continue;
          }
          for (const p of pages) {
            for (const width of p.widths ?? WIDTHS) {
              const shot = await shoot(
                phase,
                place.base,
                p,
                width,
                finder ? `${slugOf(row.sourceKey)}/` : "",
              );
              if ("why" in shot) {
                whys.add(shot.why);
                failures.push(
                  `${row.sourceKey} ${p.name ?? p.path} ${phase} ${width}: ${shot.why}`,
                );
                continue;
              }
              captured++;
              const item: EvidenceItem = {
                key: `capture:${phase}:${slugOf(p.name ?? p.path)}:${width}`,
                type: "screenshot",
                label: `${p.name ?? p.path} ${phase}, ${width} wide`,
                storageKey: shot.key,
                url: shot.url,
                origin: "capture",
                phase,
                width: shot.width,
                height: shot.height,
              };
              items.push(item);
              compare.push({
                item,
                page: `${p.name ?? p.path} ${width}`,
                hash: shot.hash,
              });
            }
          }
        }
        if (!items.some((i) => i.phase === "after")) {
          ctx.captureWhy.set(row.sourceKey, [...whys].join("; "));
          // A picture of the old screen alone would say nothing about the change.
          captured -= items.length;
          items.length = 0;
        }
        if (markSameLooking(compare)) sameLooking.push(row.sourceKey);
        await saveEvidence(ctx.db, row.id, "capture:", items);
      }
    } finally {
      await browser.close();
    }
    const gaps = [];
    if (failures.length)
      gaps.push({
        what: `${failures.length} shots not taken`,
        why: failures.slice(0, 5).join("; "),
        fix: "Check the capture address and pages on the Projects screen, then run the gathering again",
      });
    if (ctx.captureWhy.size)
      gaps.push({
        what: `${ctx.captureWhy.size} screen changes not captured`,
        why: [...ctx.captureWhy].map(([k, w]) => `${k}: ${w}`).join("; "),
        fix: "See the reason on each change; add a page to the recipe, or a screenshot to the PR",
      });
    if (noBefore.length)
      gaps.push({
        what: `${noBefore.length} changes have no before shot by Showroom`,
        why: noBefore.join("; "),
        fix: "None for past work; a preview build of the commit a PR starts from would give one",
      });
    if (sameLooking.length)
      gaps.push({
        what: `${sameLooking.length} changes look the same before and after in Showroom's screenshots`,
        why: `${sameLooking.join(", ")}: the change shows only after a tap, an upload or an error, and Showroom only looks`,
        fix: "Add a screenshot of that moment to the PR; the labels say so meanwhile",
      });
    return {
      adapter: "capture",
      status: gaps.length ? "partial" : "ok",
      found: captured,
      summary: `${captured} screenshots taken by Showroom (scale 2) for ${screens.length - ctx.captureWhy.size} of ${screens.length} screen changes`,
      gaps,
      details: {
        failures,
        noBefore,
        sameLooking,
        blocked: [...browser.blocked],
      },
    };
  },
};
