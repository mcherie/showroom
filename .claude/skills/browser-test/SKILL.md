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
