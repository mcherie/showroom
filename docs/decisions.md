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
