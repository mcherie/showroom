# Update: pnpm Release Cooldown (Supply-Chain Guard)

**Date:** May 25, 2026
**Affects:** `pnpm-workspace.yaml`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/ci.yml`, `biome.jsonc`
**Requires:** Node 22+, pnpm 11 (the `minimumReleaseAge` setting itself needs pnpm 10.16+)

## Why

To reduce exposure to npm supply-chain attacks, the template now enforces a release cooldown: pnpm will not install a package version until it has been on the registry for at least 7 days. Most malicious releases are caught and yanked within hours to a couple of days, so a waiting window means a compromised version is likely pulled before it ever reaches us. It applies to direct and transitive dependencies.

The setting lands cleanly only on pnpm 11, so adopting it also means completing the pnpm 10 to 11 upgrade. The two changes are bundled here because you cannot do one without the other.

## What the cooldown looks like

In `pnpm-workspace.yaml`:

```yaml
# 10080 minutes = 7 days. Applies to direct and transitive deps.
minimumReleaseAge: 10080

# Exact-version exceptions for reviewed security pins whose floor lands on a
# release newer than the cooldown window. Scope each to the specific version
# so future bumps still wait the full 7 days.
minimumReleaseAgeExclude:
  - postcss@8.5.15
```

`minimumReleaseAgeExclude` matches bare names (`webpack`), exact versions (`postcss@8.5.15`), disjunctions (`webpack@4.47.0 || 5.102.1`), and name globs (`@eslint/*`). Always prefer the tightest scope.

## Adopting Into an Existing Project

Work through these in order. Steps 1 to 4 are the migration; 5 to 7 are validation.

### 1. Bump the package manager

`package.json`:

```jsonc
"packageManager": "pnpm@11.3.0"
```

Corepack (or the standalone pnpm) reads this field and self-switches. Confirm with `pnpm --version` inside the repo.

### 2. Relocate settings that pnpm 11 no longer reads

pnpm 11 stops reading the `pnpm` field in `package.json` and most pnpm settings in `.npmrc`. Move them into `pnpm-workspace.yaml`.

- **`pnpm.overrides` (package.json) becomes `overrides:` (workspace).** Delete the whole `"pnpm": { ... }` block from `package.json`. If you skip this, your version pins (including security floors) are silently ignored.
- **`onlyBuiltDependencies` (list) becomes `allowBuilds` (map).** pnpm 11 turns on `strictDepBuilds` by default, so any dependency with a build script that is not listed will error the install, not just warn. Make the list complete.

```yaml
allowBuilds:
  core-js: true
  esbuild: true
  protobufjs: true
  sharp: true

overrides:
  postcss: ">=8.5.15"
  # ...the rest of your former package.json overrides
```

- **`.npmrc` pnpm settings.** The common ones (`auto-install-peers=true`, `strict-peer-dependencies=false`, `shamefully-hoist=false`) already match pnpm 11 defaults, so leaving them is harmless even if ignored. Move any non-default settings into the workspace file.

### 3. Add the cooldown

Add `minimumReleaseAge: 10080` (see snippet above). Leave `minimumReleaseAgeExclude` empty for now; step 4 tells you what to put in it.

### 4. Regenerate the lockfile

The committed lockfile predates the policy, so it pins the newest versions and will fail the policy check. Rebuild it from scratch:

```bash
rm pnpm-lock.yaml
pnpm install
```

Do **not** rely on `pnpm clean --lockfile` if your repo defines a `clean` npm script (most do: `rm -rf .next node_modules`). pnpm runs the script instead of the built-in, so `--lockfile` is ignored and the stale lockfile survives. Delete the file directly.

If install fails with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`, read which versions it flagged:

- **Transitive or range-pinned deps** (for example `protobufjs >=8.0.2`) re-resolve automatically to an older compliant version. No action needed.
- **Security floors that pin to a too-new version** (for example `postcss >=8.5.15`, where `8.5.15` is the only version satisfying the floor and is younger than 7 days) are a genuine conflict. Add the exact version to `minimumReleaseAgeExclude`. These entries self-expire: once the version ages past the window, the exclude becomes a no-op and can be removed.

### 5. Expect in-range dependency upgrades

A fresh resolve picks the newest version in each semver range that clears the cooldown, so packages on an older locked version will move up. This is normal, but a minor bump can introduce new tool behavior. In this repo, Biome moved `^2.3.12` to `2.4.15`, which required:

```bash
pnpm exec biome migrate --write   # update biome.jsonc $schema
pnpm run lint:fix                 # apply new auto-fixes (sorted exports)
```

Re-run your lint/type/test gates after the resolve and fix whatever the upgraded tools flag.

### 6. Update CI and the deploy host

- **Bump `node-version` to 22** in every workflow that runs `pnpm install` (pnpm 11 requires Node 22+). Workflows that do not install deps need no change.
- `pnpm/action-setup@v4` reads the `packageManager` field, so do not pin a pnpm version in the workflow.
- `pnpm install --frozen-lockfile` runs the policy verification in CI. As long as the committed lockfile is compliant it stays green, and entries only age further over time, so the check does not become a time bomb.
- **Vercel / hosting:** the Node.js version is a dashboard project setting, not in the repo. Set it to 22.x or the deploy build fails the same way CI would. Vercel auto-detects the pnpm version from `packageManager`.

### 7. Validate locally

Run the CI steps on Node 22 + pnpm 11 before pushing:

```bash
pnpm install --frozen-lockfile
pnpm audit --audit-level moderate
pnpm run check:ci
pnpm run type-check:tsc
pnpm run test:coverage
```

## pnpm 11 defaults worth knowing

Bumping the major turns several protections on by default. Beyond `strictDepBuilds` (above):

- **`minimumReleaseAge` defaults to 1440 (1 day).** We override to 10080 (7 days).
- **`blockExoticSubdeps` defaults to `true`,** blocking git/tarball/non-registry transitive deps. Registry-only dependency trees are unaffected.

If a repo cannot move to Node 22 yet, a lower-risk alternative is to adopt the latest pnpm 10.x (10.33.4 or newer), which supports `minimumReleaseAge` without the pnpm 11 breaking defaults. You lose the on-by-default protections but get the cooldown.
