# Development

Commands, environment, CI, and report tooling for this template. `AGENTS.md` links here so this detail loads on demand instead of on every agent turn.

## Context-Efficient Commands

Named silent scripts show `✓` on success, full output only on failure — saves context tokens. These are individually whitelistable in Claude Code's permission system (unlike the generic `pnpm silent` wrapper).

## Development Commands

`pnpm type-check` runs `tsc` from TypeScript 7, the native (Go) compiler. CI and `next build` use the same compiler.

```bash
# Context-efficient (use these!)
pnpm silent:type-check
pnpm silent:lint
pnpm silent:test
pnpm silent:build

# Development
pnpm dev                 # Start dev server with Turbopack
pnpm lint:fix            # Auto-fix Biome issues

# Testing
pnpm test:watch          # Run tests in watch mode
pnpm test:coverage       # Run tests with coverage report
```

## Environment Variables

Required for PostHog:

```bash
NEXT_PUBLIC_POSTHOG_KEY=your_key
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
```

Optional, build-time only (set in Vercel, not locally). Enables source-map upload to PostHog Error Tracking so production stacks de-minify (see `updates/2026-07-25-posthog-source-map-upload.md`):

```bash
POSTHOG_API_KEY=phx_personal_api_key   # personal API key scoped to Error tracking: Write
POSTHOG_PROJECT_ID=12345               # numeric project id
POSTHOG_HOST=https://eu.posthog.com    # only outside the US region
```

The build checks these credentials against PostHog before wiring the upload in. If the key has expired or the project cannot be reached, the build prints `[posthog] Source-map upload skipped: ...` and finishes without maps rather than failing.

Required for the Hot Takes demo (Redis):

```bash
REDIS_URL=redis://localhost:6379
```

The `pnpm dev` command runs `scripts/check-env.sh` before starting the dev server, which validates these variables and provides setup instructions if they're missing. See `.env.example` for the full list.

## CI/CD

GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every push to `main` and on every pull request:

1. Security audit (`pnpm audit --audit-level moderate`)
2. Biome checks (via `pnpm run check:ci`)
3. Type checking
4. Vitest tests with coverage
5. Claude Code hook tests (see Worktrees)

Tests must pass before merge.

## Worktrees

A new git worktree holds only tracked files, so it has no `node_modules` and no env files, and it cannot build or run. Create worktrees with `pnpm worktree:add`, which takes the same arguments as `git worktree add`, path first:

```bash
pnpm worktree:add ../my-app-topic -b topic origin/main
pnpm worktree:add ../my-app-before --detach "$(git merge-base origin/main HEAD)"
```

After creating the worktree, it runs `scripts/worktree-setup.sh` inside it. That script symlinks `.env.local` and `.env` from the main checkout, so a key changed there reaches every worktree, then runs `pnpm install --frozen-lockfile`. It keeps any env file the worktree already has. For a worktree made some other way (by another tool, or before this script existed), run `pnpm worktree:setup` inside it.

A hook (`.claude/hooks/require-worktree-script.sh`) blocks a raw `git worktree add` from the shell tool of Claude Code or Codex and points it at `pnpm worktree:add`. Both pnpm commands are on the allow list in `.claude/settings.json`. The hook fails open: without `jq` it allows everything. CI runs its fixture test (`bash .claude/hooks/require-worktree-script.test.sh`) and fails if `jq` is missing.

If the project needs more untracked files in every worktree, add them to the loop in `scripts/worktree-setup.sh`.

## Agent configuration

The repo is set up for Claude Code and Codex. These files serve each one:

| Path | Read by | Holds |
|------|---------|-------|
| `AGENTS.md`, `docs/AGENTS.md` | All agents | Project instructions |
| `.claude/` | Claude Code | Rules (`rules/`), commands, settings, skills and the worktree hook script |
| `.agents/skills` | Codex | A symlink to `.claude/skills`, so both agents load the same skills |
| `.codex/config.toml` | Codex | Turns on hooks and registers the `next-devtools` MCP server |
| `.codex/hooks.json` | Codex | Runs `.claude/hooks/require-worktree-script.sh` before shell commands |
| `.claude/settings.json` (hooks) | Claude Code | Runs the same worktree hook |
| `.mcp.json` | Claude Code | Registers the `next-devtools` MCP server |

The repo has no `CLAUDE.md`. Claude Code 2.1.277 and later loads `AGENTS.md` natively. It stops loading it when a parent folder has a `CLAUDE.md` or you keep a personal `CLAUDE.local.md`. In that case, set **Project instructions** to `claude-md-and-agents-md` in `/config`.

Claude Code loads each file in `.claude/rules/` when you touch a path it covers. Codex does not load them, so `AGENTS.md` names each rule and when to read it.

Codex reads `.codex/` only after you trust the project. It runs the worktree hook only after you approve it once in `/hooks`. Until then Codex skips the hook, and a raw `git worktree add` goes through.

Edit skills in `.claude/skills/`. The symlink makes the change visible to Codex.

When you add an MCP server, add it to both `.mcp.json` and `.codex/config.toml`.

## Screenshots on Pull Requests

A pull request that changes what a page shows carries before-and-after screenshots in its description. They make the change easy to see in review, and looking at them helps whoever made it, person or agent, catch their own mistakes.

The GitHub CLI uploads the images to the PR itself with `--attach`, so they stay out of the repo and are never committed to any branch. This needs a `gh` version whose `gh pr edit --help` lists `--attach`.

1. Take before from where your branch meets `main` (`git merge-base origin/main HEAD`) and after from your branch's head. A second worktree at the merge base lets you build both without switching branches: `pnpm worktree:add ../<name>-before --detach "$(git merge-base origin/main HEAD)"` (see Worktrees). Build each as a production build (`pnpm build`, then `pnpm start`). Never shoot the dev server, which is not what visitors see. Use the same records in before and after, and the same user if the app has sign-in.

2. Shoot each part of a page that changes, cropped to that part, at 1280 and 390 pixels wide with a device scale factor of 2. Save the images outside the checkout, or anywhere git will not pick them up, since they are not committed.

3. Look at every image before you upload it. Check that it shows the change you meant, that nothing covers it (the cookie consent banner, until you dismiss it, a fixed header, a toast or a dialog left open), and that it shows nothing that should stay private, such as a secret, an email address, a customer's name or unreleased client material. Shoot local data, never a production database. Treat an upload as permanent, so this check is the one that matters.

4. Write the PR description to a body file. Add a `## Screenshots` section after the opening section. Open it with one line naming the before and after commits and saying both are production builds. Show the main view, and put the rest in `<details>` blocks. Reference each image by its local path with markdown image syntax and alt text, such as `![Hero after, 1280 wide](./hero-after-1280.png)`. Use markdown references rather than `<img>` tags, because gh documents rewriting markdown references only.

5. Run one command that sets the body and attaches every image it references. gh uploads the files and rewrites each reference to point at the uploaded image, keeping the alt text in the body:
   ```bash
   gh pr edit <n> --body-file pr-body.md \
     --attach ./hero-before-1280.png \
     --attach ./hero-after-1280.png
   ```
   For a new PR, `gh pr create` takes the same `--body-file` and `--attach` flags. If some uploads fail, gh still updates the PR with the ones that succeeded and exits non-zero, so rerun the same command with all the files, since the body file references every image by its local path. When the PR changes again, take new shots and rerun the same command with the new files.

If you cannot take screenshots, for example because no browser is available, say so under `## Screenshots` so the reviewer knows to check the deploy preview instead.

### On Forgejo

If the project lives on Forgejo (such as Paddington's `git.paddington.io`), steps 1 to 4 are the same, and step 5 changes. `gh` does not speak the Forgejo API, and `tea` can set a PR description but cannot attach files. Upload each image through the issue attachments API instead (a PR is an issue in Forgejo, so the PR number works as the issue index), then set the description with `tea`.

The PR must exist first, because uploads need its number. Open it with `tea pr create`, then run this with a token that has `write:issue` scope in `FORGEJO_TOKEN`:

```bash
cp pr-body.md pr-body.forgejo.md
for f in hero-before-1280.png hero-after-1280.png; do
  url=$(curl -sS -X POST -H "Authorization: token $FORGEJO_TOKEN" \
    -F "attachment=@./$f" \
    "https://git.paddington.io/api/v1/repos/<owner>/<repo>/issues/<n>/assets" \
    | jq -r .browser_download_url)
  sed -i.bak "s#(./$f)#($url)#" pr-body.forgejo.md
done
tea pr edit --login paddington --repo <owner>/<repo> <n> \
  --description-file pr-body.forgejo.md
```

The loop rewrites a copy, so `pr-body.md` keeps the local paths for the next run. Before you run `tea pr edit`, check that `pr-body.forgejo.md` has no `./` image paths left and no `null` URLs. A `null` means that upload failed, so rerun the loop. Each run uploads new copies, and earlier uploads stay listed on the PR, so rerun only when the shots changed.

## HTML Report Templates

This repo includes self-contained HTML report templates for client-facing distribution. These are single-file, zero-dependency documents with inlined JavaScript (Chart.js) that open in any browser.

### Release Plan Template

**File:** `docs/release-plan-template.html`
**Recipe:** `docs/recipes/generate-release-plan.md`

A data-driven release plan with story map, KPI grid, burndown charts, and milestone countdown. All content is controlled by a single `RELEASE_PLAN_DATA` JavaScript object (~line 923). To generate a report:

1. Copy the template and populate `RELEASE_PLAN_DATA` with project-specific data
2. Toggle sections via `config` flags (`showPersonas`, `showCharts`, `showBurndown`, etc.)
3. Set `config.showGuide: false` before sharing with clients
4. Distribute via `gh gist create` or email — Chart.js is inlined for portability

**When asked to create a release plan:** Use this template as the base. Populate the data object from provided sprint data, story lists, or project briefs. Preserve the Rangle branding unless told otherwise.
