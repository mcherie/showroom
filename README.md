# Showroom

Showroom turns a batch of merged work in any GitHub repo into a walkthrough a client clicks through and signs off. It gathers what shipped, sorts it by kind of change, collects evidence (before and after screenshots, plain-words summaries, tests, deploys), writes a short note for each change, and lets the team correct it before publishing. Nobody assembles it by hand.

Live: https://showroom.kilter.cloud

- [docs/PLAN.md](docs/PLAN.md): what it is, the rules, the build order
- [docs/decisions.md](docs/decisions.md): what was decided along the way, and why
- [docs/gathering.md](docs/gathering.md): every source, what it found on the trial project, every gap and its fix

## The five screens

| Screen | Who | What it does |
|---|---|---|
| **Projects** | team | Add a repo, say how a release is cut (dates, two tags or a milestone), invite clients |
| **Gather** | team | Run the gathering; see what each source found and what is missing, with the reason |
| **Correct** | team | Fix a note, a kind or the order, hide a change, then publish |
| **Walkthrough** | client | Step through the changes, pin a comment to a spot on a screenshot, approve or ask for changes |
| **Release status** | both | Every step with its sign-off and comments |

Every screenshot says where it comes from: **From the PR** or **Taken by Showroom**.

## Run it locally

You need Docker, Node 22, pnpm and the `kilter` command.

```bash
pnpm install
```

Create `secrets.env` in the repo root (git-ignored), one `NAME=value` per line:

| Name | For | Needed |
|---|---|---|
| `SHOWROOM_SECRET_KEY` | signs sessions and encrypts saved GitHub tokens (`openssl rand -hex 32`) | yes |
| `AUTHENTIK_CLIENT_ID`, `AUTHENTIK_CLIENT_SECRET` | Showroom's own sign-in app; any id, a random secret | yes |
| `IDP_SECRET_KEY` | Authentik's own key, random | yes |
| `SHOWROOM_TEST_TEAM_PASSWORD`, `SHOWROOM_TEST_CLIENT_PASSWORD` | the two test accounts, `team@showroom.test` and `client@example.test` | yes |
| `AUTHENTIK_API_TOKEN` | lets the app invite clients (random) | for invites |
| `GITHUB_TOKEN` | reads repos that have no token of their own | for private repos |
| `ANTHROPIC_API_KEY`, `BIFROST_API_KEY` | notes written by a model; the second is a random value starting `sk-bf-` | optional |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in, on only when both are set | optional |
| `SHOWROOM_DEV_SIGNIN=1` | a sign-in form without Authentik, local only | optional |

```bash
kilter up --detach
```

```bash
kilter db migrate
```

`kilter status` prints the app's address. Kilter runs the app, Postgres, Garage (files), Authentik (`idp/`) and Bifrost (`bifrost/`). Checks: `pnpm lint`, `pnpm type-check`, `pnpm test`.

## Add a project

1. **Projects → Add a project.** Give the repo (`owner/name`) and how the release is cut.
2. For a private repo, paste a read-only token (below). It is stored encrypted.
3. Save, then **Run the gathering**. A second run updates and never duplicates, and never overwrites what a person corrected.
4. Fix what needs fixing on **Correct**, then **Publish walkthrough**.

### The GitHub token

Showroom only reads. Make a **fine-grained personal access token**: GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → [Generate new token](https://github.com/settings/personal-access-tokens/new).

- **Resource owner:** the repo's owner. An organization may have to approve the token before it works.
- **Repository access:** Only select repositories, and just this repo.
- **Repository permissions**, all **Read-only**, everything else No access:

| Permission | What Showroom reads with it |
|---|---|
| Contents | commits, comparisons between commits or tags, files, screenshots kept in the repo |
| Pull requests | merged pull requests, their descriptions and changed files |
| Issues | linked issues |
| Actions | deploy runs, and check results |
| Deployments | GitHub deployments, and the addresses of preview builds |
| Metadata | the repo's name, homepage and default branch (GitHub adds this one itself) |

- **Organization and account permissions:** none.

GitHub does not let fine-grained tokens read single checks, so with one Showroom shows the result of each Actions workflow instead.

The token goes on the project's form, or in Kilter for every project without its own:

```bash
kilter secrets set --env prod --secret showroom-secrets GITHUB_TOKEN
```

Do not use the output of `gh auth token` there: it can do everything you can.

### Showroom's own screenshots

A project can carry a **capture recipe** (Projects → Edit → Full capture recipe). Showroom opens the pages at 1280 and 390 wide, signed in only as a seeded test account, and only looks: after signing in, every request that would write is blocked.

```json
{
  "previews": { "environment": "Preview", "bypassEnv": "MYAPP_VERCEL_BYPASS" },
  "signIn": {
    "path": "/login",
    "email": "demo@myapp.test",
    "passwordEnv": "MYAPP_TEST_PASSWORD"
  },
  "readOnlyPosts": ["/api/storage/sign"],
  "pages": [
    { "name": "Orders", "path": "/orders", "files": ["src/app/orders/"], "as": "manager@myapp.test" }
  ]
}
```

| Field | Meaning |
|---|---|
| `previews` | Open each change on its own Vercel preview, found through GitHub's deployments. Only an environment with "preview" in its name is accepted, and only `*.vercel.app` addresses. **After** is the preview of the PR's last commit; **before** is the nearest preview whose copies of the files the PR touched are the same as before it |
| `previews.bypassEnv` | Name of the variable with Vercel's Protection Bypass for Automation. Must end in `BYPASS` |
| `baseUrl`, `beforeUrl` | Instead of `previews`: fixed addresses of a build after, and before, the release |
| `signIn` | The login page and a test account at `.test`, `.example`, `.invalid` or `example.com`. `passwordEnv` names the variable with its password; or `testLogins` (`path`, `passwordEnv`) asks an address that hands out the test accounts' password |
| `pages[].files` | Shoot this page only for changes touching files under these prefixes. `as` signs in as another test account, `via` opens another page first (for apps that load data into the browser there), `scrollTo` scrolls to a text, `widths` replaces 1280 and 390 |
| `emptyTexts` | Texts that mean a page has nothing to show; such a page is not kept |
| `readOnlyPosts`, `readOnlyActions` | POST addresses, and Next.js server actions by function name, that only read, so they may pass the write block. Check each one in the project's source first |

Secrets are named in a recipe, never written in it. The deployed app has no browser, so run captures on a machine that has Playwright, look at the images, then carry them over:

```bash
pnpm collect --project <slug>
```

```bash
pnpm carry --base https://showroom.kilter.cloud --project <slug>
```

Load the local settings first (`set -a; . ./secrets.env; eval "$(kilter env)"; set +a`). `pnpm carry` takes notes and Showroom's own screenshots to another Showroom through a team-only import, signed in as the test team account; put that Showroom's password in `LIVE_TEAM_PASSWORD`. It never replaces a note a person wrote.

## Invite a client

On **Projects**, open **Clients** under the project, enter their email and press **Invite client**. Showroom creates them in its Authentik, outside the team group, and shows a one-time link. Copy it and send it yourself: Showroom sends no email. The link works once, for 3 days, and lets them set a password. They see only the published walkthroughs of that project. **New link** replaces a lost password; **Remove** takes their access away.

To let people sign in with Google, create an OAuth client in Google Cloud with the redirect address `https://<your address>/source/oauth/callback/google/`, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and deploy. It signs in people who already have an account here with that email; nobody else can join through it.

## Deploy

Secrets live in Kilter, set one at a time (the command asks for the value):

```bash
kilter secrets set --env prod --secret showroom-secrets SHOWROOM_SECRET_KEY
```

The same names as above, without `SHOWROOM_DEV_SIGNIN`. Then:

```bash
kilter deploy --env prod --timeout 30m
```

```bash
pnpm smoke --base https://showroom.kilter.cloud
```

The smoke test signs in as both test accounts and checks what each may open; it reads their passwords from the environment.

## How it works

Next.js 16 with Postgres (Drizzle), Garage for images and Authentik for sign-in, on Kilter. The collector (`src/collector/`) runs one adapter per source; evidence is in `src/evidence/`, sorting rules in `src/sorting/rules.ts`, notes in `src/notes/`. Notes come from a model through Bifrost, else `claude -p` on the machine, else a template; each must pass a plain-words check.
