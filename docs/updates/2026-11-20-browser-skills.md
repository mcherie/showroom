# Update: Browser Skills (agent-browser Guide From the CLI, playwright-cli Added)

**Date:** November 20, 2026
**Affects:** `.claude/skills/browser-test/SKILL.md` (rewritten), `.claude/skills/browser-test/references/commands.md` and `.claude/skills/browser-test/scripts/axe-audit.sh` (removed), `.claude/skills/playwright-cli/` (new: `SKILL.md` and ten files in `references/`), `CLAUDE.md` (one routing line), `.claude/settings.json` (only if it pre-grants `npx` or agent-browser)
**Requires:** agent-browser 0.42.0 or newer for `skills get core --ref commands` (0.33.0 or newer for `a11y`). For the playwright-cli skill, `@playwright/test` 1.59 or newer in a project that has a Playwright suite.
**Skip if:** your project has neither the browser-test skill (2026-03-25 update) nor a Playwright suite, and you do not want either.

## Why

The browser-test skill from the 2026-03-25 update kept its own copy of the agent-browser command list and noted v0.22.2. agent-browser has moved more than twenty minor versions since, so the copy is stale. The CLI now serves a usage guide that matches the installed version (`agent-browser skills get core`), and it has an axe-core audit built in (`agent-browser a11y`). The skill now points at those, and the hand-kept command list and the `axe-audit.sh` script go. The script also fetched axe-core from a CDN at audit time, which the built-in audit does not need.

The skill also pre-granted `Bash(npx agent-browser:*)`. That lets an agent run any agent-browser command without a prompt while the skill is active, including `eval` (any JavaScript in the page) and `install`. The new skill grants nothing, so those commands go through the normal permission check.

The template had no skill for Playwright end-to-end specs. The new playwright-cli skill is the upstream `@playwright/cli` 0.1.25 skill with a short section for this project on top. The two skill descriptions name each other, so an agent picks one by task:

| Task | Skill |
|---|---|
| Check a change by hand in the running app: open a page, click through a flow, screenshot, accessibility audit | `browser-test` (agent-browser) |
| Write, generate, run or debug Playwright specs, once the project has a suite | `playwright-cli` |

The directory keeps the name `browser-test`, so a project on the 2026-03-25 update replaces files in place and renames nothing.

## The Change

### 1. `.claude/skills/browser-test/SKILL.md`

Replace the whole file with this. If your app does not run on `http://localhost:3000`, change that line.

````markdown
---
name: browser-test
description: Drive a real browser by hand with agent-browser to check a change in the running app - open a page (e.g. localhost:3000), click through a flow, fill a form, read what rendered, take a screenshot, or run a WCAG accessibility audit. Use when manually testing or exploring the UI, verifying a fix in the browser, scraping a page, or when the user mentions agent-browser, axe-core, a11y or accessibility testing. Not for writing, generating or debugging Playwright end-to-end specs (use playwright-cli).
---

# browser-test (agent-browser)

agent-browser is a browser automation CLI for agents: Chrome over CDP, accessibility-tree snapshots, and compact `@eN` element refs.

## Load the usage guide from the CLI

This file does not list commands. The CLI serves the guide that matches the installed version, so it cannot go stale. Before the first command, run:

```bash
npx agent-browser skills get core                  # the loop, waits, common tasks, troubleshooting
npx agent-browser skills get core --ref commands   # every command and flag
```

`npx agent-browser skills list` shows the other guides (`dogfood` for a bug hunt with a report). Use bare `agent-browser` when it is installed globally.

`--ref` needs agent-browser 0.42.0 or newer. `npx agent-browser` runs a global install first if there is one, so check `npx agent-browser --version`. If it is older, update the global install (`npm install -g agent-browser`) or run a version that has it, such as `npx agent-browser@0.43.0`.

## In this repo

- **The app** runs at `http://localhost:3000` after `pnpm dev`. For PR screenshots, follow `docs/development.md` (Screenshots on Pull Requests), which uses a production build.
- **Use your own session.** `npx agent-browser session id --scope worktree --prefix task` prints a name. Pass it as `--session <name>` on every command, because each Bash call starts a new shell and an exported variable does not carry over. The default session is shared with every other agent on the machine.
- **Accessibility audit:** `npx agent-browser a11y <url> --tags wcag2a,wcag2aa --json`. The axe-core engine is built in and makes no network request. Without `--tags` it also runs axe's best-practice rules. `--selector <css>` scopes the audit to part of the page.
- **Close the browser** when done: `npx agent-browser --session <name> close`.

## Gotcha

- **Toast assertions are unreliable on fast paths.** When the screen navigates right after the action, the toast and the navigation race and the navigation usually wins. Assert on the state the action produced (the record it saved, the screen it landed on, the control that changed) and treat a caught toast as a bonus.
````

If `docs/development.md` has no "Screenshots on Pull Requests" section (2026-11-19 PR screenshots update), drop the second sentence of "The app" bullet.

### 2. Remove the old browser-test files

```bash
rm .claude/skills/browser-test/references/commands.md
rm .claude/skills/browser-test/scripts/axe-audit.sh
rmdir .claude/skills/browser-test/references .claude/skills/browser-test/scripts
```

### 3. `.claude/skills/playwright-cli/`

Copy the upstream skill out of the `@playwright/cli` 0.1.25 package. It holds Markdown only, and nothing from the package is installed or run:

```bash
mkdir -p /tmp/pwcli
npm pack @playwright/cli@0.1.25 --pack-destination /tmp/pwcli
tar -xzf /tmp/pwcli/playwright-cli-0.1.25.tgz -C /tmp/pwcli
mkdir -p .claude/skills/playwright-cli
cp -R /tmp/pwcli/package/skills/playwright-cli/. .claude/skills/playwright-cli/
```

That gives `SKILL.md` and ten files in `references/`: `element-attributes.md`, `playwright-tests.md`, `pr-attachments.md`, `request-mocking.md`, `running-code.md`, `session-management.md`, `storage-state.md`, `test-generation.md`, `tracing.md` and `video-recording.md`. Leave the reference files unedited.

Then edit the top of `.claude/skills/playwright-cli/SKILL.md`. Upstream starts like this:

```markdown
---
name: playwright-cli
description: Automate browser interactions, test web pages and work with Playwright tests.
allowed-tools: Bash(playwright-cli:*) Bash(npx playwright:*) Bash(npx --no-install playwright:*)
---

# Browser Automation with playwright-cli
```

Replace those lines with the block below. It changes the description, removes `allowed-tools`, and adds an "In this repo" section above upstream's `## Quick start`. Everything from `## Quick start` down stays as upstream wrote it.

```markdown
---
name: playwright-cli
description: Write, generate, run and debug the project's automated Playwright end-to-end tests - attach to a paused failing spec (--debug=cli), turn a recorded flow into test code, get a locator or assertion for an element, read a trace. Use when adding or fixing a *.spec.ts, or when the end-to-end check in CI is red. Applies once the project has a Playwright suite (docs/recipes/setup-playwright-vercel-e2e.md adds one). Not for checking a change by hand in the running app (use browser-test).
---

# Browser Automation with playwright-cli

## In this repo

- **When this skill applies.** Use it to write or debug Playwright specs. To check a change by hand in the running app, use the `browser-test` skill instead.
- **The template has no Playwright suite.** A project adds one with `pnpm add -D @playwright/test` and specs in `e2e/`, then wires CI with `docs/recipes/setup-playwright-vercel-e2e.md`. Until then `pnpm exec playwright` finds nothing, so use `browser-test`.
- **Run the CLI through the project's Playwright.** Wherever this guide says `playwright-cli <cmd>` or `npx playwright <cmd>`, run `pnpm exec playwright cli <cmd>` or `pnpm exec playwright <cmd>`. `playwright cli` needs Playwright 1.59 or newer. The global `@playwright/cli` package is not needed.
- **If a command or flag below fails,** the installed Playwright may be older than this guide. It ships its own copy of this guide that matches its version. `pnpm exec playwright cli --help` prints its path on the `Agent skill:` line.
- **Debug one spec:** `PLAYWRIGHT_HTML_OPEN=never pnpm exec playwright test <file-or-title-filter> --debug=cli`, run in the background, then attach as [references/playwright-tests.md](references/playwright-tests.md) describes.
- **PR screenshots:** `docs/development.md` (Screenshots on Pull Requests) is this project's convention and wins over [references/pr-attachments.md](references/pr-attachments.md). Use that reference for attaching CI failure screenshots and videos.
- Everything below this section is the upstream `@playwright/cli` skill (0.1.25), unedited. To update it, copy `skills/playwright-cli/` from the new package over this folder, then restore the frontmatter and this section.
```

Adjust the bullets to your project:

- **Suite already set up:** replace the second bullet with where your specs and config live, and the script that runs them.
- **Monorepo:** use `pnpm --filter <e2e-package> exec playwright ...` in place of `pnpm exec playwright ...`.
- **No "Screenshots on Pull Requests" section:** drop the PR screenshots bullet.

`references/pr-attachments.md` stays because the upstream `SKILL.md` links to it, and its CI section (attaching failure screenshots and videos from `test-results`) covers something the PR screenshots section does not. Its local example shoots the dev server, which the PR screenshots convention forbids, so the PR screenshots bullet tells the agent which one wins.

### 4. `CLAUDE.md`

Add the routing line from "CLAUDE.md Update" below.

## Adopting Into an Existing Project

1. Replace `.claude/skills/browser-test/SKILL.md` with the file in section 1. If your project has no browser-test skill, create the directory and the file.
2. Remove the old files with the commands in section 2. If you added your own files to `references/` or `scripts/`, keep those, remove only the two named files, and skip the `rmdir`.
3. Remove `Bash(npx:*)`, `Bash(npm:*)` and `Bash(npx agent-browser:*)` from `permissions.allow` in `.claude/settings.json` if they are there. Each lets an agent run commands that change things without a prompt, for every person on the project. Anyone who wants fewer agent-browser prompts adds the grant to their own `.claude/settings.local.json`.
4. If your project has a Playwright suite, or you plan to add one, create the playwright-cli skill with section 3 and adjust its bullets.
5. Add the `CLAUDE.md` line.
6. Run `npx agent-browser --version`. If it prints a version older than 0.42.0, update the global install with `npm install -g agent-browser`, or uninstall it so `npx` fetches a current version.

## Verification

```bash
# Only SKILL.md is left in browser-test, and neither skill pre-grants tools
ls -R .claude/skills/browser-test
grep -n "allowed-tools" .claude/skills/browser-test/SKILL.md .claude/skills/playwright-cli/SKILL.md

# The CLI serves its guide and runs the built-in audit
npx agent-browser --version
npx agent-browser skills get core --ref commands | head -1
session=$(npx agent-browser session id --scope worktree --prefix verify)
npx agent-browser --session "$session" a11y https://example.com --tags wcag2a,wcag2aa
npx agent-browser --session "$session" close
```

Success looks like this:

- `ls` lists only `SKILL.md` (plus any files your project added itself), and `grep` prints nothing.
- `--version` prints 0.42.0 or newer.
- The `skills get` line prints `# Command Reference`. An older CLI prints `Unknown flag ignored: --ref` instead.
- `a11y` prints the axe-core version and counts of violations, incomplete checks and passes.

If the project has a Playwright suite, also run:

```bash
pnpm exec playwright cli --help | head -3
```

It prints `playwright-cli - run playwright mcp commands from terminal` and an `Agent skill:` path. In a new session, ask Claude to "check the home page in the browser" and it loads `browser-test`. Ask it to "debug the failing Playwright spec" and it loads `playwright-cli`.

## Gotchas

- **`npx agent-browser` prefers a global install.** A stale global binary wins over the registry, so `--ref` can fail on a machine that installed agent-browser months ago. Check `--version` first.
- **The playwright-cli guide can be newer than the installed Playwright.** The 0.1.25 guide documents `attach --session-color`, for example, which Playwright 1.65.1's `playwright cli` does not have. The installed Playwright's own copy (path from `pnpm exec playwright cli --help`) is the one that matches.
- **Prompts are expected.** Without the pre-grant, the first agent-browser or Playwright command in a session asks for permission. To stop the prompts on your own machine, add the exact commands you want to `.claude/settings.local.json`.

## CLAUDE.md Update

Add one line to the "Where Things Live" list so an agent picks the right browser skill:

```markdown
- **Browser checks / e2e** → `browser-test` skill (agent-browser) to check a change by hand in the running app; `playwright-cli` skill to write or debug Playwright specs once the project has a suite
```
