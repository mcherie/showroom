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
