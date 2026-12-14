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
