# Kilter friction

Rough edges met in Kilter during the build.

- `bd init --skip-agents --skip-hooks` commits on its own (`bd init: initialize beads issue tracking`) and appends to `.gitignore`. Not Kilter itself, but part of its harness; harmless.
- `kilter db migrate` runs drizzle-kit inside the app pod, but a new root file (`drizzle.config.ts`) is not in Tilt's sync list and `kilter up` on a running loop says "Already running" without rebuilding. The pod kept the old image, so drizzle-kit fell back to `drizzle.config.json` and failed. Fix: `tilt trigger showroom --port <tilt port>` (tilt binary under `~/.cache/kilter/tools/`). A `kilter rebuild` verb, or syncing root config files, would help.
- The first `kilter db migrate` failed with `npx canceled due to missing packages` because the running pod predated `pnpm add drizzle-kit`; the message does not say the pod needs a rebuild.

## Authentik catalog entry pulls an image tag that does not exist (step 9)
- `kilter add authentik` writes the catalog image `ghcr.io/goauthentik/server:latest`; ghcr has no `latest` tag, so the pod sits in ErrImagePull. Fix: override in kilter.yaml with `image: ghcr.io/goauthentik/server:2026.11.0`.
- The catalog runs only the `server` process (no `worker`), points Authentik at the app's own database (`showroom`), sets no bootstrap admin, and `kilter catalog show authentik` says nothing about how to create an OIDC client. Its doc page lists Authentik under "Candidates" even though it is in the catalog.
- On deploy Authentik is badge `s` (one shared platform instance, no per-app isolation), and no command or doc says how an app registers its OIDC client on that shared instance.

## `kilter add garage` needs a second render before the app sees it (step 10)
- After `kilter add garage` and one `tilt trigger kilter-render`, Garage ran but the app's `showroom-config` ConfigMap had no `GARAGE_*` keys; a second render added them. A restarted app pod in between came up without storage settings and silently fell back to local disk.

## A new dependency does not reach the dev pod until a manual rebuild (step 10)
- After `pnpm add @aws-sdk/client-s3`, Tilt live-synced the source but kept the old image, so the dev pod had no `node_modules/@aws-sdk` and the file route quietly answered 404. `tilt trigger showroom --port 31296` rebuilt it. Nothing in `kilter status` said the pod's dependencies were stale.

## First prod deploy: the migration job cannot run drizzle-kit (step 13)
- Kilter detects drizzle and runs `npx drizzle-kit migrate` in the app image, but its own generated production Dockerfile ships only Next's standalone output: no `drizzle-kit`, no `drizzle/` folder, no `drizzle.config.ts`. The first deploy built, pushed and provisioned, then failed after 2m18s with `npx canceled due to missing packages and no YES option: ["drizzle-kit@0.31.11"]`.
- Fix: `kilter eject dockerfile-prod`, install `drizzle-kit`, `drizzle-orm` and `pg` in a small extra stage, copy them to `/opt/migrate` and link `drizzle-kit` into `node_modules` (the standalone `node_modules` is pnpm symlinks, so copying over it fails), and copy `drizzle/` and `drizzle.config.ts`. A first try that copied the full `node_modules` made the image 300 MB and the cluster pull was canceled (`context canceled`, see below). The generated Dockerfile could do this whenever it detects drizzle.

## Prod image pull canceled on a larger image (step 13)
- The second deploy pushed a 300 MB image; the migration pod sat in ImagePullBackOff with `failed to copy: httpReadSeeker ... context canceled` against the in-cluster registry mirror (127.0.0.1:30500). `kilter status --env prod --diagnose` named it a platform problem. A 60 MB smaller image (tools only) is the workaround.

## Removing a key from secrets.env leaves it in the dev Secret (step 13)
- After deleting `AUTHENTIK_PUBLIC_URL` from `secrets.env` and re-rendering, the dev `showroom-secrets` Secret still held the old key, so the app kept sending browsers to the old address. Re-rendering only adds and updates keys; `kubectl patch ... remove` was the fix.

## The cluster runs no shared Authentik, and nothing says so before deploy (step 13)
- `kilter deploy` checks declared services against the cluster, yet it deployed with `authentik` declared and `kilter status` then showed `authentik shared ? unknown: no service labeled kilter.dev/provides=authentik`. Authentik has no `mode: isolated`. Workaround: run Authentik as a component built `FROM` its image, and proxy its paths through the app (a component has no ingress).

## Large images: the node's pull through the registry mirror is canceled after ~5 minutes (step 13)
- The 413 MB Authentik component image failed twice with `context canceled` on the manifest request to `127.0.0.1:30500`, the deploy timed out and Helm rolled back. Retrying `kilter deploy` (same image) then pulled it in under 3 minutes, so the mirror had kept what it fetched. Kilter could pre-pull, or say "retry" in the fix line when the cause is a canceled pull.

## A component's port probe kills a slow first boot (step 13)
- The `idp` component restarted 3 times (exit 143) on its first deploy: the liveness check on its port fires while Authentik is still running its first migrations. It settled on its own, but a component has no key for a startup delay or probe.

## The template's cookie banner only shows in the deployed build (step 13)
- The c15t banner is absent in the dev loop and covers buttons deployed, so browser scripts that pass locally fail on prod until they decline it.

## `kilter add bifrost` cannot use your own provider key once deployed (note 1)
- In the dev loop the catalog Bifrost is private and takes provider keys in its UI; deployed, the same entry binds the cluster's shared gateway, where only the operator can add a provider. `kilter catalog show bifrost` says neither. A project with its own key has to run Bifrost as a component.
- There is no documented way to give the dev Bifrost a provider key from `secrets.env`; it is UI only.
