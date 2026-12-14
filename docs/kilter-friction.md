# Kilter friction

Rough edges met in Kilter during the build.

- `bd init --skip-agents --skip-hooks` commits on its own (`bd init: initialize beads issue tracking`) and appends to `.gitignore`. Not Kilter itself, but part of its harness; harmless.
- `kilter db migrate` runs drizzle-kit inside the app pod, but a new root file (`drizzle.config.ts`) is not in Tilt's sync list and `kilter up` on a running loop says "Already running" without rebuilding. The pod kept the old image, so drizzle-kit fell back to `drizzle.config.json` and failed. Fix: `tilt trigger showroom --port <tilt port>` (tilt binary under `~/.cache/kilter/tools/`). A `kilter rebuild` verb, or syncing root config files, would help.
- The first `kilter db migrate` failed with `npx canceled due to missing packages` because the running pod predated `pnpm add drizzle-kit`; the message does not say the pod needs a rebuild.

## Authentik catalog entry pulls an image tag that does not exist (step 9)
- `kilter add authentik` writes the catalog image `ghcr.io/goauthentik/server:latest`; ghcr has no `latest` tag, so the pod sits in ErrImagePull. Fix: override in kilter.yaml with `image: ghcr.io/goauthentik/server:2026.11.0`.
- The catalog runs only the `server` process (no `worker`), points Authentik at the app's own database (`showroom`), sets no bootstrap admin, and `kilter catalog show authentik` says nothing about how to create an OIDC client. Its doc page lists Authentik under "Candidates" even though it is in the catalog.
- On deploy Authentik is badge `s` (one shared platform instance, no per-app isolation), and no command or doc says how an app registers its OIDC client on that shared instance.
