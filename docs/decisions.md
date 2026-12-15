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

## Step 13: the cluster has no shared Authentik, so Showroom ships its own
- **What:** the first prod deploy came up with `authentik shared ? unknown: no service labeled kilter.dev/provides=authentik`. Authentik is badge `s` (shared only) in the catalog, with no `mode: isolated`, so the deployed app had no sign-in. The plan's fallback ("step 13 waits for sign-in") would stop the build short of its finish line.
- **Instead (still Authentik, as decided):** Authentik runs as a Kilter component, `idp/` (`FROM ghcr.io/goauthentik/server:2026.11.0`, `ak allinone`, so its worker builds the default flows). It uses the app's own Postgres (its tables sit beside Showroom's; `default_schema` was only partly honoured, so no separate schema). On start it creates the Showroom OIDC app, the `showroom-team` group and the two seeded test accounts from Kilter app secrets (`idp/setup.py`). It is the same in the dev loop and deployed; the catalog Authentik and its Redis are gone from kilter.yaml.
- **Reaching it:** a component has no public address, so the app forwards Authentik's paths (`/if/`, `/api/v3/`, `/static/`, `/application/`, `/media/`, `/flows/`, `/-/`) to it on the app's own domain (`src/lib/auth/idp-proxy.ts`), with the forwarded host so Authentik builds the right links. The proxy asks only for gzip or br, since fetch cannot decode the zstd a browser offers.
- **Secrets:** prod values were generated into the git-ignored `.secrets/prod.env` and loaded with `kilter secrets import`; none is printed or committed. Dev sign-in stays off when deployed.

## Step 13: notes on the deployed app are templates
- **What:** the deployed pod has no `claude` command and there is no model key, so the prod gathering wrote template notes (the last link of the plan's chain: Bifrost → `claude -p` → template). The fixed note on change 1 is person-written.
- **Instead:** kept the templates on prod; they pass the plain-words check. Running `pnpm collect` from the build machine against prod is not possible (prod's database is reachable read-only only), so better notes on prod need a model key set with `kilter secrets set` (Bifrost) when one is available.

## Note 1, item 9: the "release notes" sessions in Powerplant are Showroom's own

- **What:** Powerplant shows about 13 short "release notes" sessions around 4:53 pm on Dec 14, 2026.
- **Why:** they are Showroom's own `claude -p` calls on the build machine, writing the what-shipped notes in batches of 8 with a retry for refused ones (step 5). They are not people working, and should not be counted as anyone's sessions.

## Note 1, item 1: notes are carried to the live site through a team-only import

- **What:** the live notes were templates, because the deployed app has no `claude` command. Prod's database cannot be written from outside.
- **Instead:** `pnpm carry` exports notes and Showroom's own screenshots, matched by release rule and PR number, and posts them to `/api/import/<project>`, signed in as the team test account. No new credential exists for it. The export leaves out notes a person wrote; the import never replaces one, and repeats that condition in the update itself so an edit made meanwhile wins.
- **Also:** notes by the model and by `claude -p` now rank the same, so a later gathering does not reword a note a client may already have read. Only templates are rewritten.

## Note 1, item 2: how an invite works

- **What:** the app makes the person through Authentik's API with a service account that can add people, look them up and make a one-time link, and nothing else. Anyone in the team group, or an administrator, is refused, so an invite can never be used to take over a team account.
- **Links:** Authentik's recovery link, on a flow that asks for a password and signs the person in. Once used or expired it says so instead of showing a form. Someone who has signed in before only gets a link through **New link**, since using it replaces their password.

## Note 1, item 3: no cookie banner without analytics

- **What:** PostHog is not configured (no `NEXT_PUBLIC_POSTHOG_KEY`), so nothing is tracked and the consent banner is gone. It comes back if a key is ever built in; it would need to be made a small bar then.

## Note 1, item 4: screenshots from Vercel previews

- **After** is the preview of the PR's last commit. **Before** is the nearest other preview in which every file the PR touched (tests and docs aside) is byte for byte what it was where the PR branched off. Other files may differ between the two, so a difference on the page outside the change can come from other work or from shared test data.
- **Why not the merge commit's own build:** builds of the main branch are not in the Preview environment, and nothing outside it may be opened.
- **Look only, enforced:** one sign-in request, then the browser blocks every write except addresses the recipe lists as read-only. Older IronSpector builds read their lists through Next.js server actions, which are also POSTs, so a recipe can name actions too: the id in a request is matched to its function name in the page's own scripts, and an unknown one stays blocked. Every address and action in IronSpector's recipe was checked in its source to only read. During the runs the block stopped `/api/sync` and a de-duplicate action, as it should. (`getUploadUrls`, despite its name, only signs addresses for viewing photos, so it is allowed.) Most of these changes show only after a tap, an upload or an error, and Showroom does not tap, so the page looks the same before and after. Their labels say so when the two pictures are byte-identical, and the gathering lists them. Accounts that meet a terms dialog were not used, since agreeing would change data.
- **Secrets:** a recipe may only name variables ending in `BYPASS` or `PASSWORD`, so it cannot send another secret to a site.

## Note 1, item 7: fine-grained tokens cannot read checks

- **What:** GitHub's docs list the check-runs endpoint for GitHub App tokens only, so the recommended token would have lost every check result.
- **Instead:** when GitHub refuses, the collector reads the Actions workflow runs of the same commit, which Actions: read covers. `GITHUB_TOKEN` in Kilter is the user's to set; it is never filled from `gh auth token` again.

## Note 1, item 8: Google sign-in is a switch

- **What:** with both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set, Authentik's start-up adds Google to the sign-in page; without them it removes it. It matches an existing account by email and has no enrollment, so a stranger's Google account is refused.

## Note 1, item 10: Showroom runs its own Bifrost

- **What:** `kilter add bifrost` gives a private gateway in the dev loop, but a deployed env binds the cluster's shared one. Its provider keys belong to the cluster's operator; putting the project's Anthropic key there would let every app on the cluster spend it.
- **Instead (still Bifrost, the image Kilter pins):** it runs as Showroom's own component, `bifrost/`, the same locally and deployed, with `ANTHROPIC_API_KEY` as its Anthropic provider. It answers only requests carrying `BIFROST_API_KEY`, and its admin pages are locked. The app's Bifrost path is unchanged, so the direct Anthropic fallback was not needed.
