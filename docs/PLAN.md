# Showroom: build guide for the agent

The shared plan (locked once shared): https://claude.ai/artifact/8wPpSNuUnBV19ndXTBVi2k
This file is the same plan in the form you work from. If the two differ, the shared plan wins.

## What you are building

Showroom gathers what shipped in a batch of any GitHub project's work and turns it into a
walkthrough a client clicks through and signs off. Gathering without a person assembling it
is the point. IronSpector (`rangle/ironspector`, PRs merged 2026-12-01 to 2026-12-11, 42 of
them) is the trial project only. Nothing about IronSpector may be hard-coded.

Demo path that must work on the Kilter Portal by end of Tuesday Dec 15:
add a repo -> run the gathering -> fix one change -> publish -> sign in as the client ->
approve one change, comment on another (pinned to a spot) -> see both on Release status ->
add a second repo (`rangle/agentic-next-template`) and gather it with no code change.

## Rules

1. Work through the beads (`bd`) in order. Close a bead only when its "Done when" is proved
   and `pnpm lint`, `pnpm type-check` and `pnpm test` pass.
2. Land every change on `main` in this repo, in small commits. No PRs needed.
3. Never ask a person. On a blocker take the fallback below, write it in
   `docs/decisions.md` (what, why, what you did instead) and keep going.
4. Only read a project's repo. Never push to, comment on or open issues in it.
   Never use real customer data. Never commit a secret; secrets go in `secrets.env`
   (git-ignored) locally and `kilter secrets set` for deployed envs.
5. Save proof for each step in `docs/proof/` (test output, or a screenshot of the working screen).
6. Record each steering note the user gives in `docs/steering-notes.md` (the note, the time,
   any fix it needed). Record each rough edge in Kilter in `docs/kilter-friction.md`.
7. Stop only when step 13's smoke test passes on the Kilter Portal.

## What is already set up

- This folder: `rangle/agentic-next-template` (Next.js 16, Biome, Vitest, CI), renamed `showroom`.
- `kilter.yaml`: services `redis`, `postgres`; project `chergdev/showroom` on
  https://kilter.netshire.com (org `chergdev`). Kilter skills are in `.claude/skills/kilter-*`:
  read `kilter-cli`, `kilter-database`, `kilter-deploy` before using them.
- Local dev: `kilter up --detach` (app, Postgres, Redis). `kilter status`, `kilter logs`, `kilter env`.
- `package.json` `dev` skips `scripts/check-env.sh` where `bash` is missing (Kilter's container has none).
- This repo: https://github.com/mcherie/showroom (private). Push to `main`.
- The rangle-roles plugin is installed (framer, prototyper, builder, verifier). Use its skills where they fit.
- Build mode: one long-running agent. Do not use ultracode.
- `gh` is signed in and can read `rangle/ironspector`. Use `gh auth token` for the local GitHub token.
- Redis came with the template's demo page. Remove the demo ("Hot Takes Board") and Redis
  if nothing in Showroom uses it.
- Beads: `bd init --prefix showroom --skip-agents --skip-hooks --non-interactive`
  (never a plain `bd init`: it rewrites AGENTS.md and agent settings).
- Kilter's `--starter` only writes into an empty folder, so it was not used. `next.config`
  needs `output: 'standalone'` for the deployed image.

## Decisions already made

| Question | Decision |
|---|---|
| Project model | A project = GitHub repo + release rule (date range, two tags, or milestone) + try-it address + capture recipe (optional) + read-only token |
| Collector | A module inside the app, started from the Gather screen or `pnpm collect`. Idempotent: a re-run updates, never duplicates. Cache GitHub responses |
| Repos without PRs | Commits on the default branch become the changes |
| GitHub access | Local: `gh auth token`. Deployed: a read-only token the project owner enters, kept as a Kilter secret or encrypted in the database. Never committed |
| Sources (one adapter each) | Merged PRs, linked issues, labels, files changed, deploys (GitHub deployments and Actions runs), checks, screenshots in PR bodies, own capture, feature flags (detect and report only) |
| Kinds of change | screen, backend/API, database, infrastructure/deploy, dependencies, tests/maintenance. Sorted by files changed plus labels; rules are data, with tests |
| Evidence by kind | Screen: before/after screenshots + try-it link. Backend: routes or rules changed in plain words + covering tests. Database: what data changed shape, whether existing data was touched. Infra, deps, maintenance: one-line summary, grouped as "Behind the scenes" |
| Screenshots | Playwright, 1280 and 390 px wide, device scale 2, seeded test accounts only, each image checked before it is stored. For IronSpector follow its `docs/pull-request-screenshots.md` (local Supabase, production build, seeded `@ironspector.test` / `@northwind.test` personas) |
| Notes ("what shipped") | Provider chain: model through Bifrost if a key is configured; else the `claude -p` command on the build machine; else a template from the PR title and description. Two or three sentences, no code words |
| Files | Garage through its S3 interface (`kilter add garage`), behind one storage interface |
| Sign-in | Authentik from Kilter's catalog (`kilter add authentik`), OIDC, two roles: team and client. A client sees only published walkthroughs of their own project. Required: do not ship without it |
| Screens | Projects, Gather, Correct (team); Walkthrough, Release status (client). Sketches are at the end of the shared plan and on https://claude.ai/artifact/CpRUuWg64j8LSAAK586uN7 |

## Build order

| # | Step | Done when |
|---|---|---|
| 0 | Repo and guardrails (first commit is already pushed): beads created for every step | lint, type-check, tests pass locally and in CI |
| 1 | Data model: projects, releases, changes, sources, evidence, comments, sign-offs, seed data | Schema applies on Kilter Postgres; tests pass on seed data |
| 2 | Projects and the collector | Trial release gives 42 changes; a second run adds none |
| 3 | Sort by kind | Every one of the 42 has a kind; the sort has tests |
| 4 | Evidence: reuse PR screenshots, own capture, plain-words summaries | Every change has evidence or an explicit "missing" with its reason |
| 5 | What-shipped notes | Every change has a note a client can read |
| 6 | Projects, Gather, Correct screens | A person adds a repo, gathers, fixes a note, publishes |
| 7 | Walkthrough screen | A person clicks through every step and leaves a pinned comment |
| 8 | Release status screen | Approvals and comments from step 7 show |
| 9 | Authentik sign-in, team and client roles | A client account opens only its own published walkthrough |
| 10 | Garage storage | Images load from Garage locally and deployed |
| 11 | Second repo | `rangle/agentic-next-template` gathers with no code change |
| 12 | `docs/gathering.md`: every source, what it found, every gap, the fix for each | Numbers match the Gather screen |
| 13 | Deploy to the Kilter Portal (`kilter deploy`), smoke test | The walkthrough opens at its Kilter address after sign-in |

Steps 1 to 5 come first: they are the point of the POC.

## Fallbacks

| Blocker | Do this instead |
|---|---|
| Trial project won't build for screenshots | Use screenshots already in PRs; mark the rest "screenshot missing" with the reason; record it in `docs/gathering.md` |
| No model key | `claude -p`, then the template |
| Authentik won't run from the catalog | Finish the screens behind a development sign-in that is off in the deployed build, then return to it. Step 13 waits for sign-in |
| Garage not ready | Local disk behind the same storage interface, then switch |
| Deploy fails | `kilter status --env prod --diagnose`, fix, retry. If the platform is the cause, log it as friction and leave the local Kilter demo working |
| GitHub rate limits | Read the cache |
| Second repo has no merged PRs | Use its commits |

## Known facts about the trial

- 42 PRs merged Dec 1 to 11. First sort by main kind: 17 screen, 10 backend, 13 tests or
  maintenance, 2 dependencies, 0 infrastructure. 5 include a database migration.
- 30 reference an issue. Labels: 16 `maintenance`, 2 `dependencies`. 7 carry screenshots.
- No GitHub releases. Every merge to `main` runs `deploy-production.yml`.
- No feature flag service (PostHog is analytics only).
- Its example settings file is `apps/foundation/.env.example`; local Supabase starts with `pnpm db:start`.

## Out of scope

Reading a real feature flag service, links into Roundhouse or Station, email or Slack
notices, code hosts other than GitHub, showing the walkthrough to a real client.
