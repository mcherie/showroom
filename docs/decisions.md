# Decisions taken during the build

Each entry: what, why, what was done instead. Blockers that took a fallback from `docs/PLAN.md` go here.

## Step 3: first sort differs from the plan's estimate

- **What:** The plan's first sort of the 42 trial PRs was 17 screen, 10 backend, 13 tests/maintenance, 2 dependencies, 5 with a migration. The rules give 14 screen, 7 backend, 19 maintenance, 2 dependencies, and 7 with a database change.
- **Why:** 16 PRs carry the `maintenance` label and 3 more touch only tests, so labels and test-only changes make 19 maintenance; the rules let a label decide. Seven PRs, not five, touch `supabase/migrations`, `supabase/schemas` or `supabase/tests` (counted from the files GitHub returns).
- **Instead:** Kept the data-driven result. The rules are data in `src/sorting/rules.ts` (labels, titles, paths, weights, screen share) with tests in `src/sorting/sort.test.ts`; a person can change any kind on the Correct screen and gathering keeps it.
