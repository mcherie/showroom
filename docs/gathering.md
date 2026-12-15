# What the gathering finds

Written by `pnpm gathering:report` from the database the app reads, so every number here is the
number on that project's Gather screen (both use `src/lib/stats.ts` and the stored source results).
Generated 2026-12-15 23:25 UTC.

## How to read this

Each source is one adapter in `src/collector/adapters/`, `src/sorting/`, `src/evidence/` or
`src/notes/`. A source is **ok** when it read everything it should, **partial** when it read
what it could and says what it missed, **failed** when it could not run. Every gap names what is
missing, why, and the fix.

## rangle/agentic-next-template

Release **Mar 1 – Mar 31, 2026** (draft), last gathered 2026-12-14 22:31 UTC.

| Gather screen card | Number |
| --- | --- |
| Changes found | 6 (6 pull requests, 0 commits) |
| Screen changes | 2 (2 with screenshots) |
| Backend and database | 2 (2 backend, 0 database) |
| Behind the scenes | 2 |
| Changes that include a database change | 0 |

| Source | Status | Found | What it found | Gaps and fixes |
| --- | --- | ---: | --- | --- |
| Merged pull requests | ok | 6 | 6 merged pull requests match the release rule | none |
| Commits on the default branch | ok | 0 | Not needed: the release has merged pull requests | none |
| Files changed | ok | 6 | 45 file changes across 6 changes | **1 changes have files without a diff**: GitHub omits the diff of binary or very large files *Fix:* Sorting uses the file paths, which are always present |
| Labels | ok | 0 | No change carries a label | **6 changes have no label**: Labels are optional on GitHub *Fix:* Sorting falls back to the files changed |
| Linked issues | ok | 1 | 1 of 6 changes reference an issue or PR; 1 link an issue (0 name only other PRs) | **5 changes link no issue**: The PR names no issue it closes or mentions *Fix:* The note is written from the PR title and description alone |
| Checks | ok | 5 | 5 changes ran checks; 4 passed every check | **1 changes have no check runs**: No CI ran on the PR's last commit, or the commit is gone *Fix:* Nothing to fix in Showroom; the walkthrough shows no check result for these |
| Deploys | ok | 5 | 5 of 6 changes reached a deploy (5 succeeded). 146 GitHub deployments, 0 deploy workflow runs | **1 changes have no matching deploy**: No deploy run on their merge commit (runs can batch several merges, or the merge was squashed into a later run) *Fix:* None needed when the next deploy run on the default branch includes them; check the repo's deploy history |
| Feature flags | ok | 0 | No feature-flag checks added in this release | **Flag state is not known**: Showroom detects flags in code only; it reads no flag service (out of scope) *Fix:* Mention on the Correct screen, in the note, whether a flagged change is switched on |
| Sort by kind | ok | 6 | 2 screen, 2 backend, 0 database, 0 infrastructure, 1 dependencies, 1 maintenance. 0 include a database change | none |
| Screenshots in PR descriptions | ok | 0 | 0 changes carry screenshots in their PR description (0 new images stored in Garage) | none |
| Own capture | ok | 4 | 4 screenshots captured (1280 and 390 wide, scale 2) for 2 screen changes | none |
| Plain-words summaries | ok | 6 | 4 plain-words summaries, 0 database shape notes, 2 try-it links; 2 pieces of evidence marked missing with a reason | **Covering tests missing on 2 changes**: see each change *Fix:* None in Showroom; the change shipped without tests that touch it, which the reviewer sees on that step |
| What-shipped notes | ok | 6 | 6 of 6 changes have a note (this run: none rewritten; chain: claude-cli → template) | **Model through Bifrost not used**: No Bifrost key is configured *Fix:* Set BIFROST_URL and BIFROST_API_KEY |

## rangle/ironspector

Release **Dec 1 – Dec 11, 2026** (published), last gathered 2026-12-15 23:16 UTC.

| Gather screen card | Number |
| --- | --- |
| Changes found | 42 (42 pull requests, 0 commits) |
| Screen changes | 14 (10 with screenshots) |
| Backend and database | 7 (7 backend, 0 database) |
| Behind the scenes | 21 |
| Changes that include a database change | 7 |

| Source | Status | Found | What it found | Gaps and fixes |
| --- | --- | ---: | --- | --- |
| Merged pull requests | ok | 42 | 42 merged pull requests match the release rule | none |
| Commits on the default branch | ok | 0 | Not needed: the release has merged pull requests | none |
| Files changed | ok | 42 | 1058 file changes across 42 changes | none |
| Labels | ok | 22 | 22 changes carry labels: 16 maintenance, 4 Agent implement, 2 dependencies, 1 held-for-review | **20 changes have no label**: Labels are optional on GitHub *Fix:* Sorting falls back to the files changed |
| Linked issues | partial | 23 | 30 of 42 changes reference an issue or PR; 23 link an issue (7 name only other PRs) | **19 changes link no issue**: The PR names no issue it closes or mentions *Fix:* The note is written from the PR title and description alone<br>**1 references could not be read (#1482)**: The number may point at another repo, or the issue was deleted or transferred *Fix:* None needed; the note is written from the PR, and the reference stays in its description |
| Checks | ok | 42 | 42 changes ran checks; 37 passed every check | none |
| Deploys | ok | 28 | 28 of 42 changes reached a deploy (28 succeeded). 300 GitHub deployments, 27 deploy workflow runs (deploy-production.yml) | **14 changes have no matching deploy**: No deploy run on their merge commit (runs can batch several merges, or the merge was squashed into a later run) *Fix:* None needed when the next deploy run on the default branch includes them; check the repo's deploy history |
| Feature flags | ok | 0 | No feature-flag checks added in this release | **Flag state is not known**: Showroom detects flags in code only; it reads no flag service (out of scope) *Fix:* Mention on the Correct screen, in the note, whether a flagged change is switched on |
| Sort by kind | ok | 42 | 14 screen, 7 backend, 0 database, 0 infrastructure, 2 dependencies, 19 maintenance. 7 include a database change | none |
| Screenshots in PR descriptions | ok | 5 | 5 changes carry screenshots in their PR description (0 new images stored in Garage) | none |
| Own capture | partial | 48 | 48 screenshots taken by Showroom (scale 2) for 10 of 14 screen changes | **4 screen changes not captured**: pr:1470: the preview opens but the test account cannot sign in (it says "Couldn't reach the server"); pr:1489: the preview opens but the test account cannot sign in (it says "Couldn't reach the server"); pr:1493: the preview opens but the test account cannot sign in (it says "Couldn't reach the server"); pr:1496: the preview opens but the test account cannot sign in (it says "Couldn't reach the server") *Fix:* See the reason on each change; add a page to the recipe, or a screenshot to the PR<br>**1 changes have no before shot by Showroom**: pr:1475: no Preview build has its files as they were before the change *Fix:* None for past work; a preview build of the commit a PR starts from would give one<br>**8 changes look the same before and after in Showroom's screenshots**: pr:1436, pr:1440, pr:1437, pr:1443, pr:1434, pr:1469, pr:1477, pr:1513: the change shows only after a tap, an upload or an error, and Showroom only looks *Fix:* Add a screenshot of that moment to the PR; the labels say so meanwhile |
| Plain-words summaries | ok | 42 | 42 plain-words summaries, 7 database shape notes, 14 try-it links; 4 pieces of evidence marked missing with a reason | **Screenshot missing on 4 changes**: see each change; the reason is the one found when Showroom looked *Fix:* Add a capture recipe on the Projects screen, or add screenshots to the PR description; the walkthrough offers Try it meanwhile |
| What-shipped notes | ok | 42 | 42 of 42 changes have a note (this run: none rewritten; chain: model → claude-cli → template) | none |

## The trial against the plan's known facts

The plan lists facts about the trial (rangle/ironspector, Dec 1 to 11 2026). Where the gathering
differs, the gathering is counted from what GitHub returns, and `docs/decisions.md` says why.

| Plan says | Gathering found | Why |
| --- | --- | --- |
| 42 PRs merged | 42 | Same. A second run adds none. |
| 17 screen, 10 backend, 13 tests or maintenance, 2 dependencies | 14 screen, 7 backend, 19 maintenance, 2 dependencies | 16 PRs carry the `maintenance` label and 3 more touch only tests; a label decides. Rules are data in `src/sorting/rules.ts`; a person can change any kind on Correct. |
| 5 include a database migration | 7 include a database change | Seven PRs touch `supabase/migrations`, `supabase/schemas` or `supabase/tests`. |
| 30 reference an issue | 30 reference an issue or PR; 23 link an issue | 7 of the 30 name only other PRs. Both numbers are on the Linked issues row. One reference (#1482) cannot be read. |
| Labels: 16 maintenance, 2 dependencies | 16 maintenance, 2 dependencies (plus 4 Agent implement, 1 held-for-review) | Same; the other labels are counted too. |
| 7 carry screenshots | 5 carry images (25 images) | #1477 mentions `<img>` only in its text; one more names screenshots without images. |
| Every merge runs `deploy-production.yml` | 28 of 42 matched to a deploy run | 27 runs; runs batch several merges, so 14 merges have no run on their own merge commit. |
| No feature flag service | No flag checks added | Flags are detected in code only; flag state is out of scope. |

## Fallbacks taken

- **Own screenshots of the trial.** IronSpector's screens are looked at on the Vercel preview of each
  PR, signed in as a seeded test account, with every write blocked. The *before* picture is the
  nearest other preview where every file the PR touched is as it was before the PR, so something else
  on the page can also differ. Where a change only shows in a state the test data does not hold, the two
  pictures look alike. A change with no preview, or no page in the recipe, keeps "Screenshot missing"
  with the reason.
- **Where gathering runs.** The app image has no browser, so gathering from the deployed Gather screen
  reuses PR screenshots and keeps the captures it has. `pnpm collect` on a machine with Playwright
  takes new ones; `pnpm carry` takes them, and the notes, to the live site.
- **Notes.** A model through Showroom's own Bifrost, else `claude -p` where it exists, else a plain
  template. A note by either Claude route is kept on later runs; a person's note is never replaced.
- **Checks with a fine-grained token.** GitHub refuses single checks to such a token, so the Actions
  workflow results of the commit are used.
