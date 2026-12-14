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

# Codex sends the same tool_input inside a payload with more fields.
printf '{"hook_event_name":"PreToolUse","turn_id":"t","cwd":"/x","tool_name":"Bash","tool_input":{"command":"git worktree add ../x"},"tool_use_id":"c"}' | "$hook" 2>/dev/null
if [ $? -eq 2 ]; then echo "ok   block  (Codex payload)"; passed=$((passed + 1)); else echo "FAIL (Codex payload) was not blocked"; fail=1; fi

# A non-Bash payload (no command) passes straight through.
printf '{"tool_name":"Read","tool_input":{"file_path":"/x"}}' | "$hook" 2>/dev/null
if [ $? -eq 0 ]; then echo "ok   allow  (no command)"; passed=$((passed + 1)); else echo "FAIL (no command) was blocked"; fail=1; fi

[ $fail -eq 0 ] && echo "PASS ($passed checks)" || echo "FAILED"
exit $fail
