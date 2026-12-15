import type { Adapter } from "@/collector/types";
import { captureBlocker, reasonNotSeen } from "./capture";
import {
  describeBackend,
  describeBehindTheScenes,
  describeDatabase,
  describeDependencies,
  tryItPath,
} from "./describe";
import { type EvidenceItem, saveEvidence } from "./save";

/**
 * Evidence by kind. Screen: try-it link (screenshots come from the PR and own capture).
 * Backend: routes and rules changed in plain words, plus covering tests. Database: what
 * data changed shape and whether existing data was touched. The rest: one line, shown
 * under "Behind the scenes". Anything missing is stated with its reason.
 */
export const summaries: Adapter = {
  name: "summaries",
  label: "Plain-words summaries",
  phase: "enrich",
  async run(ctx) {
    const counts = { summaries: 0, tryIt: 0, missing: 0, database: 0 };
    const missingReasons = new Map<string, number>();
    const captureWhy = captureBlocker(ctx.project.captureRecipe);
    // No try-it address on the project: fall back to the repo's homepage on GitHub, if it has one.
    let tryIt = ctx.project.tryItUrl ?? undefined;
    let tryItFrom = "the project's try-it address";
    if (!tryIt) {
      const meta = await ctx.gh
        .get<{ homepage?: string | null }>(`/repos/${ctx.owner}/${ctx.repo}`)
        .catch(() => undefined);
      if (meta?.homepage && /^https?:\/\//.test(meta.homepage)) {
        tryIt = meta.homepage;
        tryItFrom = "the repo's homepage on GitHub";
      }
    }
    for (const row of ctx.saved.values()) {
      const files = ctx.drafts.get(row.sourceKey)?.files ?? row.files;
      const items: EvidenceItem[] = [];
      const missing = (key: string, label: string, why: string) => {
        items.push({
          key: `derived:missing:${key}`,
          type: "missing",
          label,
          text: why,
          origin: "derived",
        });
        missingReasons.set(label, (missingReasons.get(label) ?? 0) + 1);
        counts.missing++;
      };
      const kind = row.kind ?? "maintenance";

      if (kind === "screen") {
        if (tryIt) {
          const path = tryItPath(files);
          items.push({
            key: "derived:try-it",
            type: "try-it",
            label: "Try it",
            url: new URL(path ?? "/", tryIt).href,
            text: `${path ? `Opens ${path}` : "Opens the app"} (from ${tryItFrom})`,
            origin: "derived",
          });
          counts.tryIt++;
        } else {
          missing(
            "try-it",
            "Try-it link",
            "The project has no try-it address and its repo names no homepage",
          );
        }
        const shots = await ctx.db.query.evidence.findMany({
          where: (e, { and, eq }) =>
            and(eq(e.changeId, row.id), eq(e.type, "screenshot")),
        });
        if (!shots.length) {
          const found = ctx.captureWhy?.get(row.sourceKey);
          const earlier = await ctx.db.query.evidence.findFirst({
            where: (e, { and, eq }) =>
              and(
                eq(e.changeId, row.id),
                eq(e.key, "derived:missing:screenshot"),
              ),
          });
          missing(
            "screenshot",
            "Screenshot",
            found
              ? `No screenshots in the PR description, and Showroom did not capture this change: ${found}.`
              : reasonNotSeen(earlier?.text, captureWhy),
          );
        }
      }

      if (
        kind === "screen" ||
        kind === "backend" ||
        row.kinds.includes("backend")
      ) {
        const b = describeBackend(files);
        if (b.text) {
          items.push({
            key: "derived:routes",
            type: "routes",
            label: "What changed behind the screen",
            text: b.text,
            origin: "derived",
          });
          counts.summaries++;
        } else if (kind === "backend") {
          missing(
            "routes",
            "What changed",
            "No route, action or server module could be read from the files",
          );
        }
        if (b.tests.length) {
          items.push({
            key: "derived:tests",
            type: "tests",
            label: "Covering tests",
            text: `${b.tests.length} test file${b.tests.length === 1 ? "" : "s"} changed with this work: ${b.tests
              .slice(0, 5)
              .map((t) => t.path.split("/").pop())
              .join(
                ", ",
              )}${b.tests.length > 5 ? ` and ${b.tests.length - 5} more` : ""}.`,
            origin: "derived",
          });
        } else if (kind === "backend") {
          missing(
            "tests",
            "Covering tests",
            "No test file changed with this work",
          );
        }
      }

      if (row.kinds.includes("database")) {
        const d = describeDatabase(files);
        items.push({
          key: "derived:schema",
          type: "schema",
          label: "What data changed shape",
          text: `${d.lines.length ? `${d.lines.join(". ")}.` : "No change of shape could be read."} ${d.touchesExistingData ? `Existing data is touched: ${d.touching.join(", ")}.` : "Existing data is not touched: only new tables, columns or rules."}`,
          origin: "derived",
        });
        counts.database++;
      }

      if (
        kind === "dependencies" ||
        kind === "maintenance" ||
        kind === "infrastructure"
      ) {
        items.push({
          key: "derived:summary",
          type: "summary",
          label: "Behind the scenes",
          text:
            kind === "dependencies"
              ? describeDependencies(files)
              : describeBehindTheScenes(files),
          origin: "derived",
        });
        counts.summaries++;
      }
      if (!items.length)
        missing(
          "all",
          "Evidence",
          "Nothing could be read from this change's files",
        );
      await saveEvidence(ctx.db, row.id, "derived:", items);
    }
    return {
      adapter: "summaries",
      status: "ok",
      found: ctx.saved.size,
      summary: `${counts.summaries} plain-words summaries, ${counts.database} database shape notes, ${counts.tryIt} try-it links; ${counts.missing} pieces of evidence marked missing with a reason`,
      gaps: [...missingReasons.entries()].map(([what, n]) => ({
        what: `${what} missing on ${n} changes`,
        why:
          what === "Screenshot"
            ? (captureWhy ??
              "see each change; the reason is the one found when Showroom looked")
            : "see each change",
        fix:
          what === "Screenshot"
            ? "Add a capture recipe on the Projects screen, or add screenshots to the PR description; the walkthrough offers Try it meanwhile"
            : what === "Covering tests"
              ? "None in Showroom; the change shipped without tests that touch it, which the reviewer sees on that step"
              : "See the reason on each change in the Correct screen",
      })),
      details: { ...counts, missing: Object.fromEntries(missingReasons) },
    };
  },
};
