#!/bin/bash
# PreToolUse hook (Bash): blocks a raw `git worktree add`, because the new
# worktree would have no env files or node_modules. Points at
# `pnpm worktree:add`, which creates the worktree and sets it up.
#
# Serves Claude Code (.claude/settings.json) and Codex (.codex/hooks.json).
# Both send `tool_name: "Bash"` with the shell string in `.tool_input.command`,
# and both block the call on exit 2 with the reason on stderr.
#
# Fails open: without jq it allows everything. To disable it, remove its
# entry from `hooks` in .claude/settings.json and .codex/hooks.json.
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
