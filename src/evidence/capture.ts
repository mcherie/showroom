import type { Adapter } from "@/collector/types";
import type { CaptureRecipe } from "@/db/schema";
import { getStorage } from "@/storage";
import { imageInfo, rejectImage } from "./image";
import { type EvidenceItem, saveEvidence } from "./save";

/** Clicks a consent banner's decline button, the privacy-preserving choice. */
const DECLINE_CONSENT = `(() => {
  const b = [...document.querySelectorAll("button, [role=button]")].find((el) => /^(reject all|decline( all)?|only (necessary|essential)|necessary only)$/i.test((el.textContent || "").trim()));
  if (b) { b.click(); return true; }
  return false;
})()`;

export const WIDTHS = [1280, 390] as const;
const HEIGHTS: Record<number, number> = { 1280: 800, 390: 844 };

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
  if (!recipe?.baseUrl)
    return "the project has no capture recipe with the address of a running build";
  if (!recipe.pages?.length) return "the capture recipe names no pages";
  if (recipe.signIn && !isTestAccount(recipe.signIn.email))
    return "the capture account is not a seeded test account";
  if (recipe.signIn && !process.env[recipe.signIn.passwordEnv])
    return `the capture password (${recipe.signIn.passwordEnv}) is not set here`;
  return undefined;
}

export function pagesFor(recipe: CaptureRecipe, files: string[]) {
  return (recipe.pages ?? []).filter(
    (p) =>
      !p.files?.length ||
      p.files.some((prefix) => files.some((f) => f.startsWith(prefix))),
  );
}

type Browser = { newContext(o: object): Promise<Ctx>; close(): Promise<void> };
type Ctx = { newPage(): Promise<Page>; close(): Promise<void> };
type Page = {
  goto(url: string, o?: object): Promise<{ status(): number } | null>;
  fill(sel: string, v: string): Promise<void>;
  click(sel: string): Promise<void>;
  waitForLoadState(s: string): Promise<void>;
  screenshot(o: object): Promise<Buffer>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: string): Promise<T>;
  innerText(sel: string): Promise<string>;
  title(): Promise<string>;
};

async function launch(): Promise<Browser | undefined> {
  try {
    const name = "playwright";
    const pw = (await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ name
    )) as { chromium: { launch(o: object): Promise<Browser> } };
    return await pw.chromium.launch({ headless: true });
  } catch {
    return undefined;
  }
}

/** Showroom's own screenshots: Playwright at 1280 and 390 wide, device scale 2, signed in as a seeded test account. */
export const capture: Adapter = {
  name: "capture",
  label: "Own capture",
  phase: "enrich",
  async run(ctx) {
    const recipe = ctx.project.captureRecipe;
    const screens = [...ctx.saved.values()].filter((c) => c.kind === "screen");
    const blocker = captureBlocker(recipe);
    if (blocker || !recipe) {
      return {
        adapter: "capture",
        status: "partial",
        found: 0,
        summary: `No own capture: ${blocker}`,
        gaps: [
          {
            what: `${screens.length} screen changes not captured by Showroom`,
            why: blocker ?? "",
            fix: "Add a capture recipe on the Projects screen; screenshots already in PRs are used meanwhile",
          },
        ],
        details: { blocker },
      };
    }
    const browser = await launch();
    if (!browser) {
      return {
        adapter: "capture",
        status: "partial",
        found: 0,
        summary: "No own capture: no browser on this machine",
        gaps: [
          {
            what: "Screens not captured",
            why: "Playwright's Chromium is not installed where gathering ran",
            fix: "Run `pnpm collect` on a machine with Playwright",
          },
        ],
        details: { blocker: "no browser" },
      };
    }
    const storage = await getStorage();
    const failures: string[] = [];
    // Each page is shot once per phase and width, then shared by every change that needs it.
    type Shot = { key: string; url: string; width?: number; height?: number };
    const shots = new Map<string, Shot | null>();
    const shoot = async (
      phase: "before" | "after",
      base: string,
      width: number,
      path: string,
    ) => {
      const id = `${phase}:${path}:${width}`;
      if (shots.has(id)) return shots.get(id) ?? undefined;
      shots.set(id, null);
      const context = await browser.newContext({
        viewport: { width, height: HEIGHTS[width] },
        deviceScaleFactor: 2,
      });
      try {
        const page = await context.newPage();
        if (recipe.signIn) {
          await page.goto(new URL(recipe.signIn.path, base).href, {
            waitUntil: "load",
          });
          await page.fill(
            recipe.signIn.emailField ?? 'input[type="email"]',
            recipe.signIn.email,
          );
          await page.fill(
            recipe.signIn.passwordField ?? 'input[type="password"]',
            process.env[recipe.signIn.passwordEnv] ?? "",
          );
          await page.click(recipe.signIn.submit ?? 'button[type="submit"]');
          await page.waitForLoadState("load");
        }
        const url = new URL(path, base).href;
        const res = await page.goto(url, {
          waitUntil: "load",
          timeout: 45_000,
        });
        await page.waitForTimeout(800);
        // Decline a cookie or consent banner so it does not cover the page.
        await page.evaluate<boolean>(DECLINE_CONSENT);
        await page.waitForTimeout(1500);
        const status = res?.status() ?? 0;
        const text = (await page.innerText("body")).trim();
        if (
          status >= 400 ||
          text.length < 20 ||
          /application error|not found|internal server error/i.test(
            await page.title(),
          )
        ) {
          failures.push(`${path} ${width}: page not shown (HTTP ${status})`);
          return undefined;
        }
        const bytes = await page.screenshot({ fullPage: false, type: "png" });
        const why = rejectImage(bytes);
        if (why) {
          failures.push(`${path} ${width}: ${why}`);
          return undefined;
        }
        const info = imageInfo(bytes);
        const slug =
          path.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "home";
        const key = `projects/${ctx.project.slug}/release-${ctx.release.id}/capture-${phase}-${slug}-${width}.png`;
        await storage.put(key, bytes, "image/png");
        const shot = { key, url, width: info?.width, height: info?.height };
        shots.set(id, shot);
        return shot;
      } catch (e) {
        failures.push(
          `${path} ${width}: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`,
        );
        return undefined;
      } finally {
        await context.close();
      }
    };
    let captured = 0;
    try {
      for (const row of screens) {
        const pages = pagesFor(
          recipe,
          row.files.map((f) => f.path),
        );
        const items: EvidenceItem[] = [];
        for (const [phase, base] of [
          ["before", recipe.beforeUrl],
          ["after", recipe.baseUrl],
        ] as const) {
          if (!base) continue;
          for (const p of pages) {
            for (const width of WIDTHS) {
              const shot = await shoot(phase, base, width, p.path);
              if (!shot) continue;
              const slug =
                p.path.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "home";
              items.push({
                key: `capture:${phase}:${slug}:${width}`,
                type: "screenshot",
                label: `${p.name ?? p.path} ${phase}, ${width} wide`,
                storageKey: shot.key,
                url: shot.url,
                origin: "capture",
                phase,
                width: shot.width,
                height: shot.height,
              });
            }
          }
        }
        await saveEvidence(ctx.db, row.id, "capture:", items);
      }
      captured = [...shots.values()].filter(Boolean).length;
    } finally {
      await browser.close();
    }
    return {
      adapter: "capture",
      status: failures.length ? "partial" : "ok",
      found: captured,
      summary: `${captured} screenshots captured (1280 and 390 wide, scale 2) for ${screens.length} screen changes`,
      gaps: failures.length
        ? [
            {
              what: `${failures.length} shots not taken`,
              why: failures.slice(0, 5).join("; "),
              fix: "Check the capture address and pages on the Projects screen, then run the gathering again",
            },
          ]
        : [],
      details: { failures },
    };
  },
};
