/**
 * pnpm collect --repo owner/name --from 2026-12-01 --to 2026-12-11
 * pnpm collect --project <slug>          (re-gather a saved project)
 * Options: --tags v1..v2, --milestone "M3", --try-it <url>, --cache-only,
 *          --recipe <file.json> (save a full capture recipe on the project)
 *          --capture <base url of a running build> --capture-pages /,/about
 *
 * Token: GITHUB_TOKEN, else `gh auth token` on this machine.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { gather } from "../src/collector";
import {
  captureRecipeSchema,
  projectBySlug,
  upsertProject,
} from "../src/collector/projects";
import { getDb } from "../src/db";
import { projects } from "../src/db/schema";

const { values: a } = parseArgs({
  options: {
    repo: { type: "string" },
    project: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    tags: { type: "string" },
    milestone: { type: "string" },
    "try-it": { type: "string" },
    capture: { type: "string" },
    "capture-pages": { type: "string" },
    recipe: { type: "string" },
    "cache-only": { type: "boolean", default: false },
  },
});

if (!process.env.GITHUB_TOKEN) {
  try {
    process.env.GITHUB_TOKEN = execSync("gh auth token", {
      encoding: "utf8",
    }).trim();
  } catch {
    console.warn(
      "No GITHUB_TOKEN and no gh login: unauthenticated GitHub (60 requests an hour)",
    );
  }
}

const db = getDb();
let project = a.project ? await projectBySlug(db, a.project) : undefined;
if (a.repo) {
  const rule = a.tags
    ? {
        kind: "tags" as const,
        fromTag: a.tags.split("..")[0] ?? "",
        toTag: a.tags.split("..")[1] ?? "",
      }
    : a.milestone
      ? { kind: "milestone" as const, milestone: a.milestone }
      : { kind: "dates" as const, from: a.from ?? "", to: a.to ?? "" };
  const captureRecipe = a.capture
    ? {
        baseUrl: a.capture,
        pages: (a["capture-pages"] ?? "/").split(",").map((path) => ({ path })),
      }
    : undefined;
  project = await upsertProject(db, {
    repo: a.repo,
    releaseRule: rule,
    tryItUrl: a["try-it"],
    captureRecipe,
  });
}
if (project && a.recipe) {
  const captureRecipe = captureRecipeSchema.parse(
    JSON.parse(readFileSync(a.recipe, "utf8")),
  );
  await db
    .update(projects)
    .set({ captureRecipe })
    .where(eq(projects.id, project.id));
}
if (!project)
  throw new Error("give --repo owner/name with a rule, or --project <slug>");

const t0 = Date.now();
const report = await gather(db, project.id, {
  github: { cacheOnly: a["cache-only"] },
  log: (m) => console.log(m),
});
console.log(
  `\nproject ${project.slug} release ${report.releaseId}: ${report.total} changes (${report.added} added, ${report.updated} updated) in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
);
for (const s of report.sources)
  console.log(`  [${s.status}] ${s.adapter}: ${s.summary}`);
console.log(`GitHub: ${JSON.stringify(report.github)}`);
process.exit(0);
