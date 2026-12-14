# Update: Worktree Setup Without Conductor

**Date:** November 19, 2026
**Affects:** `scripts/worktree-add.sh` (new), `scripts/worktree-setup.sh` (new), `.claude/hooks/require-worktree-script.sh` (new), `.claude/hooks/require-worktree-script.test.sh` (new), `.github/workflows/ci.yml`, `.claude/settings.json`, `package.json`, `docs/development.md`, `CLAUDE.md`, `conductor.json` and `scripts/conductor-setup.sh` (removed)
**Requires:** `jq` for the hook (without it the hook allows everything) and in CI

## Why

A new git worktree holds only tracked files. It has no `node_modules` and no env files, so a build in it fails, or it builds and then fails at runtime because `NEXT_PUBLIC_*` values are inlined at build time. The before-and-after screenshot steps (2026-11-19 PR screenshots update) build in a merge-base worktree, so they hit this directly.

The 2026-05-29 Conductor update solved it with a setup script, but the script only worked inside Conductor, because it read the main checkout's path from `CONDUCTOR_ROOT_PATH`. We no longer use Conductor. This update replaces it with a script any worktree can use, makes it the way worktrees get created, and blocks the raw git command for Claude so agents cannot skip the setup.

## The Change

### 1. `scripts/worktree-setup.sh`

Sets up an existing worktree. It finds the main checkout from `git worktree list` instead of an environment variable.

```bash
#!/bin/bash
# Makes a fresh git worktree buildable: links the gitignored env files from
# the main checkout, then installs dependencies. Run inside the new worktree:
#   pnpm worktree:setup

set -euo pipefail

# The first entry git lists is always the main checkout.
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
here=$(git rev-parse --show-toplevel)

if [ "$main" = "$here" ]; then
  echo "This is the main checkout. Run this from inside a worktree." >&2
  exit 1
fi

cd "$here"

# Env files git does not track (.env.example is committed). Symlinks, so a
# key changed in the main checkout reaches every worktree.
for env_file in .env.local .env; do
  src="$main/$env_file"
  if [ -e "$env_file" ]; then
    echo "  Kept existing $env_file"
  elif [ -f "$src" ]; then
    ln -s "$src" "$env_file"
    echo "  Linked $env_file"
  fi
done

pnpm install --frozen-lockfile
```

List your project's untracked files in the loop. A monorepo lists them by path, for example `apps/web/.env supabase/.env`.

### 2. `scripts/worktree-add.sh`

Creates a worktree and sets it up in one step. It passes its arguments straight to `git worktree add`, so every git option works.

```bash
#!/bin/bash
# Creates a git worktree and makes it buildable in one step. Takes the same
# arguments as `git worktree add`, path first:
#   pnpm worktree:add ../my-repo-topic -b topic origin/main
#   pnpm worktree:add ../my-repo-before --detach "$(git merge-base origin/main HEAD)"

set -euo pipefail

if [ $# -eq 0 ] || [[ $1 == -* ]]; then
  echo "Usage: pnpm worktree:add <path> [git worktree add options] [<commit-ish>]" >&2
  exit 1
fi

here=$(git rev-parse --show-toplevel)
path=$1

git worktree add "$@"

# Run setup from this checkout, since an older commit may predate the script.
cd "$path"
"$here/scripts/worktree-setup.sh"
```

The path must come first, because the script reads it from `$1`. pnpm runs scripts from the package root, so a relative path resolves from there.

### 3. `.claude/hooks/require-worktree-script.sh`

Blocks `git worktree add` (including `git -C <dir> worktree add`) from Claude's Bash tool and tells Claude to use the script. The script's own `git worktree add` runs inside pnpm, not through the Bash tool, so the hook does not see it.

```bash
#!/bin/bash
# PreToolUse hook (Bash): blocks a raw `git worktree add`, because the new
# worktree would have no env files or node_modules. Points at
# `pnpm worktree:add`, which creates the worktree and sets it up.
#
# Fails open: without jq it allows everything. To disable it, remove its
# entry from `hooks` in .claude/settings.json.
# Test: bash .claude/hooks/require-worktree-script.test.sh

input=$(cat)

# Fast path: most commands never mention a worktree. Quotes are dropped
# first, with the backslashes JSON puts before them, so `git wor"ktree" add`
# is not skipped.
case "${input//[\'\"\\]/}" in
  *worktree*) ;;
  *) exit 0 ;;
esac

command -v jq >/dev/null 2>&1 || exit 0

cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
# Drop quotes so `bash -c "git worktree add ..."` and `git "worktree" add` match.
cmd=${cmd//\'/}; cmd=${cmd//\"/}

# Matches `git worktree add` and `git -C <dir> worktree add`, but not
# `pnpm worktree:add`.
if printf '%s' "$cmd" | grep -Eq '(^|[;&|(]|[[:space:]])git([[:space:]][^;&|]*)?[[:space:]]worktree[[:space:]]+add([[:space:]]|$)'; then
  echo "Use \`pnpm worktree:add <path> [git worktree add options]\` instead of \`git worktree add\`. It runs the same git command, then links env files and installs dependencies so the worktree can build. See docs/development.md (Worktrees)." >&2
  exit 2
fi

exit 0
```

The fast path skips `jq` for any payload that does not mention a worktree, so the hook costs almost nothing on ordinary commands. It drops quotes before it looks, so a command that splits the word with quotes (`git wor"ktree" add`) still reaches the full check.

### 4. `.claude/hooks/require-worktree-script.test.sh`

The hook fails open, so an edit that breaks it would stop guarding without any error. This fixture test feeds it payloads and checks which are blocked.

```bash
#!/usr/bin/env bash
# Fixture test for require-worktree-script.sh: feeds the hook PreToolUse
# payloads and checks which are blocked (exit 2) and which pass (exit 0).
# Run: bash .claude/hooks/require-worktree-script.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")" && pwd)/require-worktree-script.sh"
command -v jq >/dev/null 2>&1 || { echo "SKIP: jq not installed (the hook allows everything without it)"; exit 0; }
fail=0
passed=0

check() { # expect(block|allow) command
  local expect=$1 cmd=$2 code got
  jq -cn --arg c "$cmd" '{tool_name:"Bash",tool_input:{command:$c}}' | "$hook" 2>/dev/null
  code=$?
  case $code in 2) got=block ;; 0) got=allow ;; *) got="exit $code" ;; esac
  if [ "$got" = "$expect" ]; then
    echo "ok   $expect  $cmd"; passed=$((passed + 1))
  else
    echo "FAIL expected $expect, got $got  $cmd"; fail=1
  fi
}

# Raw worktree creation, in the forms an agent writes it.
check block 'git worktree add ../my-app-topic -b topic origin/main'
check block 'git -C /path/to/my-app worktree add ../x --detach HEAD'
check block 'git fetch origin main && git worktree add ../x origin/main'
check block 'git worktree add ../x'

# Quote-wrapped retries, the shape an agent tries after a block.
check block 'bash -c "git worktree add ../x"'
check block "sh -c 'git worktree add ../x'"
check block 'git "worktree" add ../x'
# Quotes that split the word must not slip past the fast path.
check block 'git wor"ktree" add ../x'
check block "git wor'ktree' add ../x"
check allow 'bash -c "pnpm worktree:add ../x"'

# The script, and other worktree commands.
check allow 'pnpm worktree:add ../my-app-topic -b topic origin/main'
check allow 'pnpm worktree:setup'
check allow 'git worktree list'
check allow 'git worktree remove ../x'
check allow 'git worktree prune'

# Ordinary work.
check allow 'git status'
check allow 'pnpm silent:test'
check allow 'gh pr view 12'
check allow 'git log --oneline --grep worktree'

# A non-Bash payload (no command) passes straight through.
printf '{"tool_name":"Read","tool_input":{"file_path":"/x"}}' | "$hook" 2>/dev/null
if [ $? -eq 0 ]; then echo "ok   allow  (no command)"; passed=$((passed + 1)); else echo "FAIL (no command) was blocked"; fail=1; fi

[ $fail -eq 0 ] && echo "PASS ($passed checks)" || echo "FAILED"
exit $fail
```

Add any command your project runs often to the "Ordinary work" checks.

Make all four files executable:

```bash
chmod +x scripts/worktree-add.sh scripts/worktree-setup.sh .claude/hooks/require-worktree-script.sh .claude/hooks/require-worktree-script.test.sh
```

### 5. `.github/workflows/ci.yml`

Run the test in CI. The test skips without `jq`, so the step checks for `jq` first and fails if it is missing. `ubuntu-latest` ships `jq`.

```yaml
      # The Claude Code hooks fail open, so an edit that breaks one would merge
      # green and silently stop guarding. Their fixture tests skip without jq,
      # so a missing jq fails the step instead of passing it.
      - name: Claude Code hook tests
        run: |
          command -v jq >/dev/null || { echo "jq is required for the hook tests"; exit 1; }
          bash .claude/hooks/require-worktree-script.test.sh
```

If the project has other hook tests, list them in the same step.

### 6. `package.json`

```json
"worktree:add": "./scripts/worktree-add.sh",
"worktree:setup": "./scripts/worktree-setup.sh"
```

### 7. `.claude/settings.json`

Add both commands to `permissions.allow`, and register the hook:

```json
{
  "permissions": {
    "allow": [
      "Bash(pnpm worktree:add:*)",
      "Bash(pnpm worktree:setup)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/require-worktree-script.sh"
          }
        ]
      }
    ]
  }
}
```

Merge these into your existing file. Do not replace the allow list.

### 8. Remove Conductor

Delete `conductor.json` and `scripts/conductor-setup.sh`.

## Adopting Into an Existing Project

1. Create the four files from sections 1 to 4, and change the env-file loop in `worktree-setup.sh` to your project's untracked files.
2. Run the `chmod +x` command from section 4.
3. Add the CI step from section 5.
4. Add the two `package.json` scripts and the `.claude/settings.json` entries.
5. If the project still has `conductor.json` and `scripts/conductor-setup.sh`, delete them. Copy any extra files the Conductor script linked into the new script's loop first.
6. Add a Worktrees section to `docs/development.md`. It should say why a fresh worktree cannot build, show the two `pnpm worktree:add` examples, and name `pnpm worktree:setup` for worktrees made some other way.
7. Add the `CLAUDE.md` line from "CLAUDE.md Update" below.

## Verification

```bash
# The fixture test passes (prints PASS and exits 0)
bash .claude/hooks/require-worktree-script.test.sh

# The hook blocks the raw command (exit 2) and allows the script (exit 0)
echo '{"tool_input":{"command":"git worktree add ../x"}}' | .claude/hooks/require-worktree-script.sh; echo $?
echo '{"tool_input":{"command":"pnpm worktree:add ../x"}}' | .claude/hooks/require-worktree-script.sh; echo $?
# A quote-wrapped retry is blocked too (exit 2)
echo '{"tool_input":{"command":"bash -c \"git worktree add ../x\""}}' | .claude/hooks/require-worktree-script.sh; echo $?

# A worktree comes out ready to build
pnpm worktree:add ../wt-check --detach HEAD
ls -la ../wt-check/.env.local ../wt-check/node_modules
git worktree remove --force ../wt-check
```

The test prints `PASS (20 checks)`. The hook checks print `2`, `0` and `2`. The `ls` shows `.env.local` as a symlink into the main checkout (if the main checkout has one) and a `node_modules` folder.

## Gotchas

- **The hook guards Claude's Bash tool only.** A person typing `git worktree add` in their own terminal is not blocked. If they do, they run `pnpm worktree:setup` inside the new worktree afterwards.
- **Tools that make worktrees themselves skip the script.** Claude Code's own worktree feature creates worktrees without the Bash tool, so the hook does not see them. Run `pnpm worktree:setup` inside such a worktree.
- **A commit message that quotes the command is blocked too.** `git commit -m "... git worktree add ..."` matches. Write the message to a file and commit with `-F`.
- **Symlinked env files are shared.** Editing `.env.local` in a worktree edits the main checkout's file. To give one worktree different values, delete the symlink there and create a real file.

## CLAUDE.md Update

Add one routing line so agents use the script before they try git:

```markdown
- **Worktrees** → create with `pnpm worktree:add <path> [git worktree add args]`, which also links env files and installs dependencies; a hook blocks raw `git worktree add`. Details in `docs/development.md` (Worktrees)
```
