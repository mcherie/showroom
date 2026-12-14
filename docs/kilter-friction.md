# Kilter friction

Rough edges met in Kilter during the build.

- `bd init --skip-agents --skip-hooks` commits on its own (`bd init: initialize beads issue tracking`) and appends to `.gitignore`. Not Kilter itself, but part of its harness; harmless.
- `kilter db migrate` runs drizzle-kit inside the app pod, but a new root file (`drizzle.config.ts`) is not in Tilt's sync list and `kilter up` on a running loop says "Already running" without rebuilding. The pod kept the old image, so drizzle-kit fell back to `drizzle.config.json` and failed. Fix: `tilt trigger showroom --port <tilt port>` (tilt binary under `~/.cache/kilter/tools/`). A `kilter rebuild` verb, or syncing root config files, would help.
- The first `kilter db migrate` failed with `npx canceled due to missing packages` because the running pod predated `pnpm add drizzle-kit`; the message does not say the pod needs a rebuild.
