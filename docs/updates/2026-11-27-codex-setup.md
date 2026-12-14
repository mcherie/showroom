# Update: One AGENTS.md and Codex Setup

**Date:** November 27, 2026
**Affects:** `CLAUDE.md` → `AGENTS.md` (renamed), `docs/CLAUDE.md` → `docs/AGENTS.md` (renamed), `.codex/config.toml` (new), `.codex/hooks.json` (new), `.agents/skills` (new symlink), `.claude/hooks/require-worktree-script.sh`, `.claude/hooks/require-worktree-script.test.sh`, `.claude/rules/test-scoping.md`, `.claude/skills/create-update/SKILL.md`, `.github/workflows/claude-implement.yml`, `.github/workflows/opencode-review.yml`, `README.md`, `docs/development.md`, `docs/conventions.md`, `docs/posthog-integration.md`, `docs/recipes/*.md`
**Requires:** Claude Code 2.1.277 or later, which loads `AGENTS.md` natively. The worktree script and hook (2026-11-19 worktree setup update) for the hook step.
**Skip if:** nobody on the project runs Codex or another agent that reads `AGENTS.md`.

## Why

The template was set up for Claude Code only. Codex reads different files: `AGENTS.md` for instructions, `.codex/` for config and hooks, and `.agents/skills` for skills. Without them a Codex session starts with no project instructions, no skills, no MCP server, and nothing to stop a raw `git worktree add`.

This update gives every agent one set of files, with no second copy of anything. The instructions move from `CLAUDE.md` to `AGENTS.md`, which Claude Code, Codex and OpenCode all read. Skills stay in `.claude/skills/`, and the worktree hook stays one script. Each Codex file points at the Claude Code file it shares.

| Concern | Claude Code reads | Codex reads | Shared source |
|---|---|---|---|
| Instructions | `AGENTS.md` | `AGENTS.md` | `AGENTS.md` |
| Path-scoped rules | `.claude/rules/*.md`, loaded by path | nothing by path | `AGENTS.md` names each rule and when to read it |
| Skills | `.claude/skills/` | `.agents/skills` | `.claude/skills/` (symlink) |
| Hooks | `.claude/settings.json` | `.codex/hooks.json` | `.claude/hooks/require-worktree-script.sh` |
| MCP servers | `.mcp.json` | `.codex/config.toml` | none: keep the two lists in step by hand |

## What Changed

### `CLAUDE.md` becomes `AGENTS.md`

```bash
git mv CLAUDE.md AGENTS.md
git mv docs/CLAUDE.md docs/AGENTS.md
```

The content moves unchanged, apart from three edits to the root file:

1. The title is `# AGENTS.md`, and the opening line names every agent:
   ```markdown
   This file holds the project instructions for Claude Code, Codex and other coding agents working in this repository.
   ```
2. A new routing line under "Where Things Live":
   ```markdown
   - **Agent setup (Claude Code and Codex)** → `docs/development.md` (Agent configuration). Claude Code loads each file in `.claude/rules/` by path and Codex does not, so a new rule also needs a line in this file saying when to read it
   ```
3. Each line that routes to a rule says when an agent other than Claude Code should read it. The template has one rule:
   ```markdown
   Full rules in `.claude/rules/test-scoping.md`: Claude Code loads it with test files, and other agents read it before editing a test file (`*.test.*`, `*.spec.*`, `__tests__/`)
   ```

Every live reference to `CLAUDE.md` then changes to `AGENTS.md`: the prompts in `claude-implement.yml` and `opencode-review.yml`, the test-scoping rule, the create-update skill (its doc skeleton now ends in `## AGENTS.md Update`), the reference docs and the recipes. The dated files in `docs/updates/` stay as written. `docs/AGENTS.md` tells readers to take `CLAUDE.md` in an older update as `AGENTS.md`.

### `.codex/config.toml`

```toml
# Project config for Codex. Codex applies it only once the project is trusted.

[features]
hooks = true

# Mirrors .mcp.json, which serves Claude Code.
[mcp_servers.next-devtools]
command = "npx"
args = ["-y", "next-devtools-mcp@latest"]
```

### `.codex/hooks.json`

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "hooks": [
          {
            "command": "\"$(git rev-parse --show-toplevel)\"/.claude/hooks/require-worktree-script.sh",
            "type": "command"
          }
        ],
        "matcher": "^Bash$"
      }
    ]
  }
}
```

Codex has no `$CLAUDE_PROJECT_DIR`, so the command finds the repo root with `git rev-parse --show-toplevel`. Codex sends the hook the same `tool_input.command` field Claude Code does and blocks the call on exit 2, so the script needs no changes to its logic.

### `.agents/skills`

A symlink, tracked in git:

```bash
mkdir -p .agents
ln -s ../.claude/skills .agents/skills
```

### Hook script comment and test

In `.claude/hooks/require-worktree-script.sh`, the header comment now names both agents:

```bash
# Serves Claude Code (.claude/settings.json) and Codex (.codex/hooks.json).
# Both send `tool_name: "Bash"` with the shell string in `.tool_input.command`,
# and both block the call on exit 2 with the reason on stderr.
#
# Fails open: without jq it allows everything. To disable it, remove its
# entry from `hooks` in .claude/settings.json and .codex/hooks.json.
```

In `.claude/hooks/require-worktree-script.test.sh`, a new check sits before the "non-Bash payload" check:

```bash
# Codex sends the same tool_input inside a payload with more fields.
printf '{"hook_event_name":"PreToolUse","turn_id":"t","cwd":"/x","tool_name":"Bash","tool_input":{"command":"git worktree add ../x"},"tool_use_id":"c"}' | "$hook" 2>/dev/null
if [ $? -eq 2 ]; then echo "ok   block  (Codex payload)"; passed=$((passed + 1)); else echo "FAIL (Codex payload) was not blocked"; fail=1; fi
```

### `docs/development.md`

A new "Agent configuration" section after "Worktrees":

```markdown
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
```

The Worktrees paragraph about the hook now says it serves Claude Code and Codex. The README carries the `/config` instruction too.

## Adopting Into an Existing Project

1. Rename every tracked `CLAUDE.md` to `AGENTS.md`, in its own folder:
   ```bash
   git ls-files | grep 'CLAUDE\.md$' | while read -r f; do git mv "$f" "$(dirname "$f")/AGENTS.md"; done
   ```
   If the project already has a root `AGENTS.md` that points at `CLAUDE.md`, delete the pointer first. If it holds other content, such as a `nextjs-agent-rules` block or a Beads block, move that content into the renamed file.
2. Make the three edits to the root `AGENTS.md` listed above. Add a "when to read it" line for every file in `.claude/rules/`, with the paths from that rule's `paths` frontmatter.
3. Find what still names the old file and change each live reference:
   ```bash
   git grep -n 'CLAUDE\.md' -- . ':!docs/updates'
   ```
   Expect hits in workflow prompts, rules, skills, the README and docs. Leave a line that is about `CLAUDE.local.md` or a parent folder's `CLAUDE.md`. If the project has `.rangle/template.json`, change any `"surface": "CLAUDE.md"` entry.
4. Create `.codex/config.toml`. Copy every server in the project's `.mcp.json` into it as an `[mcp_servers.<name>]` table. Leave out a server that needs a secret until you have decided how Codex gets it.
5. If the project has the worktree hook, create `.codex/hooks.json` with the content above, then update the hook's comment and add the test check. A monorepo that also has `.claude/hooks/enforce-root-commands.sh` adds a second entry to the same `hooks` array with that script's path.
6. Create the `.agents/skills` symlink. If `.gitignore` ignores `.agents/`, replace that line so the symlink is tracked:
   ```gitignore
   /.agents/*
   !/.agents/skills
   ```
7. Add the "Agent configuration" section to the project's contribution doc, with the table changed to match the files the project has. Add the `/config` instruction to the README.
8. Each person who runs Codex opens the repo in Codex, trusts the project, runs `/hooks` and approves the worktree hook.

## Gotchas

- **Claude Code can stop loading `AGENTS.md`.** A `CLAUDE.md` in a parent folder, or a personal `CLAUDE.local.md`, makes Claude Code ignore `AGENTS.md` unless **Project instructions** is `claude-md-and-agents-md` in `/config`. A session that starts without the project's conventions is the sign. Each person sets this once.
- **CI runs its own Claude Code.** The `claude.yml`, `claude-code-review.yml` and `claude-implement.yml` workflows use the version the action bundles. Check that it is 2.1.277 or later after the rename, by opening one PR and reading whether the review follows the project's conventions.
- **Codex skips an unapproved hook without saying so.** Until step 8 is done on a machine, a raw `git worktree add` goes through. A change to the hook's command in `.codex/hooks.json` needs a new approval.
- **`bd init` and `bd setup codex` write to these files.** On a project that uses Beads, run `bd init` with `--skip-agents --skip-hooks`. A bare `bd init` overwrites `AGENTS.md` and generates content in `.agents/` and `.codex/`.
- **Next.js writes `AGENTS.md` too.** `next dev` can add a block marked `nextjs-agent-rules` to an `AGENTS.md` beside the app's `package.json`. In a single-app repo that is the root file. Commit the block with your work, because `next dev` adds it again if you remove it.

## Verification

```bash
git ls-files | grep -c 'CLAUDE\.md$'
git grep -n 'CLAUDE\.md' -- . ':!docs/updates'
bash .claude/hooks/require-worktree-script.test.sh
readlink .agents/skills
git ls-files AGENTS.md .codex .agents
```

The first command prints `0`. The second prints only lines about `CLAUDE.local.md`, a parent folder's `CLAUDE.md`, or older updates. The test prints `PASS` and lists `ok   block  (Codex payload)`. `readlink` prints `../.claude/skills`. `git ls-files` lists `AGENTS.md`, `.agents/skills`, `.codex/config.toml` and `.codex/hooks.json`.

Then check each agent. In Claude Code, start a session and ask what the project's server action pattern is. It answers from `AGENTS.md` without reading a file. In Codex, ask it to run `git worktree add ../x`. The hook blocks the command and names `pnpm worktree:add`. Ask which skills it has, and it lists the ones in `.claude/skills/`.

## AGENTS.md Update

This update creates the file. The three edits are listed under "What Changed".
