# Decisions taken during the build

Each entry: what, why, what was done instead. Blockers that took a fallback from `docs/PLAN.md` go here.

## Step 3: first sort differs from the plan's estimate

- **What:** The plan's first sort of the 42 trial PRs was 17 screen, 10 backend, 13 tests/maintenance, 2 dependencies, 5 with a migration. The rules give 14 screen, 7 backend, 19 maintenance, 2 dependencies, and 7 with a database change.
- **Why:** 16 PRs carry the `maintenance` label and 3 more touch only tests, so labels and test-only changes make 19 maintenance; the rules let a label decide. Seven PRs, not five, touch `supabase/migrations`, `supabase/schemas` or `supabase/tests` (counted from the files GitHub returns).
- **Instead:** Kept the data-driven result. The rules are data in `src/sorting/rules.ts` (labels, titles, paths, weights, screen share) with tests in `src/sorting/sort.test.ts`; a person can change any kind on the Correct screen and gathering keeps it.

## Step 4: the trial project is not built for Showroom's own screenshots (fallback taken)

- **What:** Own capture of IronSpector needs, per its `docs/pull-request-screenshots.md`, a local Supabase, the repo's env files, and two production builds per PR (merge base and head), signed in as a seeded persona. For 14 screen PRs that is 28 builds against one local database reset between them.
- **Why:** Not doable alongside the rest of the build in the hackathon window, and Showroom only reads the repo (no clone-and-run pipeline yet).
- **Instead (plan fallback):** Screenshots already in the PRs are reused (5 PRs, 25 images, read through the GitHub contents API, each checked as a real image before it is stored). The other 9 screen changes carry an explicit "Screenshot missing" with the reason. Own capture is built (Playwright, 1280 and 390 wide, device scale 2, seeded test accounts only, consent banners declined, each image checked) and proved on `rangle/agentic-next-template`'s public demo. A project turns it on with a capture recipe (address of a running build, pages, optional seeded sign-in). Recorded in `docs/gathering.md` at step 12.
- **Also:** the plan expected 7 PRs with screenshots; 5 carry images. #1477 mentions `<img>` only in its text.

## Step 5: no model key, so notes come from `claude -p` (fallback taken)

- **What:** No Bifrost key (`BIFROST_URL`, `BIFROST_API_KEY`) is configured for this build.
- **Why:** None was provided; Bifrost is in Kilter's catalog but needs a provider key behind it.
- **Instead (plan fallback):** The chain runs Bifrost → `claude -p` → template. On the build machine all 42 trial notes come from `claude -p` (batches of 8, one retry told why a note was refused). In the deployed app there is no `claude` command, so a re-gather there keeps the existing notes (a better note is never downgraded) and writes templates only for new changes. Every note must pass `noteProblem` (one to three sentences, no code words); a person's note is never replaced.

## Step 9: Authentik set up from the command line, not a bootstrap admin
- **What:** the catalog Authentik runs only the `server` process, with no worker and no bootstrap admin, so its default sign-in flows never get created and nobody can log in to its admin screens. Its `latest` image tag also does not exist (see kilter-friction.md).
- **Why it matters:** the plan says Authentik OIDC with team and client roles; without flows there is no login page.
- **Instead:** pinned `ghcr.io/goauthentik/server:2026.11.0` in kilter.yaml, and wrote `scripts/authentik-setup.sh` (`pnpm authentik:setup`). It applies the needed default blueprints with `ak apply_blueprint`, then uses `ak shell` to create the `showroom` OIDC provider and app (code flow + PKCE), a `showroom-team` group, and two seeded test accounts, `team@showroom.test` (in the team group) and `client@example.test`. Client secret and test passwords are generated into `secrets.env` and reach the pod on stdin only. Membership of `showroom-team` makes a person team; anyone else is a client and sees only projects that list their email. The app reads userinfo over the back channel (`AUTHENTIK_URL`, in-cluster) and sends browsers to `AUTHENTIK_PUBLIC_URL`.

## Step 10's bead stays open until the deploy
- **What:** step 10 is done when images load from Garage "locally and deployed". The deployed half can only be checked after step 13's deploy.
- **Instead:** proved the local half (docs/proof/step-10-smoke.txt), left the bead open, and closed steps 11 and 12 with `--force` past that dependency. Step 13's smoke test checks that deployed images come from Garage and closes step 10 with it.
