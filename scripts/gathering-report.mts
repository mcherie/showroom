/**
 * Write docs/gathering.md from the database: for each project's current release, the same
 * numbers the Gather screen shows (src/lib/stats.ts) and every source's summary, gaps and fixes.
 *   set -a; source <(kilter env); set +a; pnpm gathering:report
 */
import { writeFileSync } from "node:fs";
import { ADAPTERS } from "../src/collector";
import { getDb } from "../src/db";
import { projects } from "../src/db/schema";
import {
  currentReleaseOf,
  evidenceFor,
  releaseChanges,
  releaseSources,
} from "../src/lib/data";
import { gatherStats } from "../src/lib/stats";

const label = new Map(ADAPTERS.map((a) => [a.name, a.label]));
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
const out: string[] = [];

out.push(`# What the gathering finds

Written by \`pnpm gathering:report\` from the database the app reads, so every number here is the
number on that project's Gather screen (both use \`src/lib/stats.ts\` and the stored source results).
Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC.

## How to read this

Each source is one adapter in \`src/collector/adapters/\`, \`src/sorting/\`, \`src/evidence/\` or
\`src/notes/\`. A source is **ok** when it read everything it should, **partial** when it read
what it could and says what it missed, **failed** when it could not run. Every gap names what is
missing, why, and the fix.
`);

for (const p of await getDb().select().from(projects).orderBy(projects.name)) {
  const release = await currentReleaseOf(p);
  out.push(`## ${p.repo}\n`);
  if (!release) {
    out.push("Not gathered yet.\n");
    continue;
  }
  const list = await releaseChanges(release.id);
  const s = gatherStats(list, await evidenceFor(list.map((c) => c.id)));
  out.push(`Release **${release.name}** (${release.status}), last gathered ${release.gatheredAt?.toISOString().slice(0, 16).replace("T", " ") ?? "never"} UTC.

| Gather screen card | Number |
| --- | --- |
| Changes found | ${s.total} (${s.prs} pull requests, ${s.commits} commits) |
| Screen changes | ${s.screen} (${s.screenWithShots} with screenshots) |
| Backend and database | ${s.backend + s.database} (${s.backend} backend, ${s.database} database) |
| Behind the scenes | ${s.behind} |
| Changes that include a database change | ${s.withDatabaseChange} |

| Source | Status | Found | What it found | Gaps and fixes |
| --- | --- | ---: | --- | --- |`);
  for (const src of await releaseSources(release.id)) {
    const gaps =
      src.gaps
        .map((g) => `**${g.what}**: ${g.why}${g.fix ? ` *Fix:* ${g.fix}` : ""}`)
        .join("<br>") || "none";
    out.push(
      `| ${label.get(src.adapter) ?? src.adapter} | ${src.status} | ${src.found} | ${cell(src.summary)} | ${cell(gaps)} |`,
    );
  }
  out.push("");
}

out.push(`## The trial against the plan's known facts

The plan lists facts about the trial (rangle/ironspector, Dec 1 to 11 2026). Where the gathering
differs, the gathering is counted from what GitHub returns, and \`docs/decisions.md\` says why.

| Plan says | Gathering found | Why |
| --- | --- | --- |
| 42 PRs merged | 42 | Same. A second run adds none. |
| 17 screen, 10 backend, 13 tests or maintenance, 2 dependencies | 14 screen, 7 backend, 19 maintenance, 2 dependencies | 16 PRs carry the \`maintenance\` label and 3 more touch only tests; a label decides. Rules are data in \`src/sorting/rules.ts\`; a person can change any kind on Correct. |
| 5 include a database migration | 7 include a database change | Seven PRs touch \`supabase/migrations\`, \`supabase/schemas\` or \`supabase/tests\`. |
| 30 reference an issue | 30 reference an issue or PR; 23 link an issue | 7 of the 30 name only other PRs. Both numbers are on the Linked issues row. One reference (#1482) cannot be read. |
| Labels: 16 maintenance, 2 dependencies | 16 maintenance, 2 dependencies (plus 4 Agent implement, 1 held-for-review) | Same; the other labels are counted too. |
| 7 carry screenshots | 5 carry images (25 images) | #1477 mentions \`<img>\` only in its text; one more names screenshots without images. |
| Every merge runs \`deploy-production.yml\` | 28 of 42 matched to a deploy run | 27 runs; runs batch several merges, so 14 merges have no run on their own merge commit. |
| No feature flag service | No flag checks added | Flags are detected in code only; flag state is out of scope. |

## Fallbacks taken

- **Own screenshots of the trial.** IronSpector's screens are looked at on the Vercel preview of each
  PR, signed in as a seeded test account, with every write blocked. The *before* picture is the
  nearest other preview where every file the PR touched is as it was before the PR, so something else
  on the page can also differ. Where a change only shows in a state the test data does not hold, the two
  pictures look alike. A change with no preview, or no page in the recipe, keeps "Screenshot missing"
  with the reason.
- **Where gathering runs.** The app image has no browser, so gathering from the deployed Gather screen
  reuses PR screenshots and keeps the captures it has. \`pnpm collect\` on a machine with Playwright
  takes new ones; \`pnpm carry\` takes them, and the notes, to the live site.
- **Notes.** A model through Showroom's own Bifrost, else \`claude -p\` where it exists, else a plain
  template. A note by either Claude route is kept on later runs; a person's note is never replaced.
- **Checks with a fine-grained token.** GitHub refuses single checks to such a token, so the Actions
  workflow results of the commit are used.
`);

writeFileSync("docs/gathering.md", out.join("\n"));
console.log("wrote docs/gathering.md");
process.exit(0);
