# Update: Conductor Worktree Setup

**Date:** May 29, 2026
**Affects:** `conductor.json`, `scripts/conductor-setup.sh`
**Superseded by:** the 2026-11-19 worktree setup update (`2026-11-19-worktree-setup.md`), which removes both files and replaces them with `pnpm worktree:add`. Apply that update instead of this one.
**Skip if:** You don't run [Conductor](https://conductor.build) (the Mac app for driving multiple Claude Code agents in parallel git worktrees). The files are inert without it.

## Why

Conductor runs each agent in its own fresh git worktree. Untracked files (your real `.env.local`, `node_modules`) don't exist in a new worktree, so an agent would start with no credentials and no dependencies. This adds a per-workspace bootstrap that symlinks the untracked env files back from the main checkout and installs dependencies, so a newly-spawned agent can run the dev server immediately. The setup is opt-in tooling: it changes nothing for contributors who don't use Conductor.

## What Was Added

`conductor.json` (repo root) tells Conductor which scripts to run for each workspace:

```json
{
  "scripts": {
    "setup": "./scripts/conductor-setup.sh",
    "run": "pnpm dev"
  },
  "runScriptMode": "nonconcurrent"
}
```

- **`setup`** runs once when a workspace is created.
- **`run`** is the command Conductor's run button invokes (`pnpm dev`, which itself runs `scripts/check-env.sh` first).
- **`runScriptMode: "nonconcurrent"`** prevents multiple workspaces from running the dev server on the same port at once.

`scripts/conductor-setup.sh` (executable) runs inside the new workspace directory. `$CONDUCTOR_ROOT_PATH` is set by Conductor to the main checkout:

```bash
#!/bin/bash
# Conductor setup script — runs inside the newly-created workspace directory.
# Symlinks untracked .env files from the main checkout so agents have credentials.

set -euo pipefail

# Symlink env files that aren't tracked in git (.env.example is committed)
for env_file in .env.local .env; do
  src="$CONDUCTOR_ROOT_PATH/$env_file"
  if [ -f "$src" ] && [ ! -e "$env_file" ]; then
    ln -s "$src" "$env_file"
    echo "  Linked $env_file"
  fi
done

# Install dependencies
pnpm install --frozen-lockfile
```

Only untracked env files are symlinked. `.env.example` is committed, so it already lands in every worktree on its own.

## Adopting Into an Existing Project

1. Copy `conductor.json` (above) into the repo root verbatim.
2. Copy `scripts/conductor-setup.sh` (above) into `scripts/` and mark it executable: `chmod +x scripts/conductor-setup.sh`.
3. Adjust the `for env_file in ...` list to match where your project keeps untracked env files. The template is single-app with root-level env, so it lists `.env.local .env`. A monorepo would list app-relative paths instead (e.g. `apps/web/.env`, `supabase/.env`). Only list files that are gitignored; committed files carry over automatically.
4. Commit all of `conductor.json`, `scripts/conductor-setup.sh`, and (if applicable) this doc.

## Verification

Inside a Conductor workspace, the setup log should print a `Linked .env.local` line and finish the install cleanly. Standalone, you can sanity-check the script parses and the run command resolves:

```bash
bash -n scripts/conductor-setup.sh   # syntax check, no execution
pnpm dev                             # confirms the run command works (Ctrl-C to stop)
```

## CLAUDE.md Update

No changes needed. The files are self-documenting via their header comments, and Conductor is external dev-environment tooling rather than a codebase convention an agent needs to follow while editing.
