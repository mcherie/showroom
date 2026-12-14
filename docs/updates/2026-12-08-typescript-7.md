# Update: TypeScript 7 Replaces the tsgo Preview

**Date:** December 8, 2026
**Affects:** `package.json`, `pnpm-lock.yaml`, `.github/workflows/ci.yml`
**Requires:** Node 22 or later. The named silent scripts from the 2026-03-25 update (`silent:type-check` and friends), which this update leaves as they are.

## Why

The 2026-03-25 update ran two type checkers side by side. `pnpm type-check` used `tsgo` from `@typescript/native-preview`, a nightly build of the TypeScript 7 native (Go) compiler, for speed. CI used `pnpm type-check:tsc`, the TypeScript 5.9 `tsc`, as the backstop because the preview was a dev build.

TypeScript 7 is now a stable release, and its `tsc` is the native compiler. One stable `tsc` gives the speed of the preview and the trust of a release, so the preview package and the second script are no longer needed. Local runs, CI and `next build` now all check types with the same compiler.

## What Changes

Before:

```jsonc
// package.json
"scripts": {
  "type-check": "tsgo --noEmit",
  "type-check:tsc": "tsc --noEmit"
},
"devDependencies": {
  "@typescript/native-preview": "7.0.0-dev.20260325.1",
  "typescript": "^5.9.3"
}
```

```yaml
# .github/workflows/ci.yml
- name: Run type checking
  run: pnpm run type-check:tsc
```

After:

```jsonc
// package.json
"scripts": {
  "type-check": "tsc --noEmit"
},
"devDependencies": {
  "typescript": "^7.0.2"
}
```

```yaml
# .github/workflows/ci.yml
- name: Run type checking
  run: pnpm run type-check
```

`tsconfig.json` does not change. The template's settings (`moduleResolution: "bundler"`, `target: "ES2017"`, `esModuleInterop: true`) are all valid in TypeScript 7.

## Adopting Into an Existing Project

1. Swap the packages:

   ```bash
   pnpm remove @typescript/native-preview
   pnpm add -D typescript@^7.0.2
   ```

   If the project uses the pnpm release cooldown (`minimumReleaseAge`), TypeScript 7.0.2 is old enough to pass it.

2. In `package.json`, set `"type-check": "tsc --noEmit"` and delete the `"type-check:tsc"` script.

3. In every CI workflow, replace `pnpm run type-check:tsc` with `pnpm run type-check`. Find them with:

   ```bash
   grep -rn "type-check:tsc\|tsgo" .github/ scripts/ .claude/ AGENTS.md CLAUDE.md README.md docs/ --exclude-dir=updates
   ```

   Fix any other hits the same way (hooks, push gates and docs that name `tsgo` or `type-check:tsc`).

4. Run the checks in **Verification** below.

### Things that can break

- **Old tsconfig options.** TypeScript 7 drops options that TypeScript 5.x only deprecated, for example `moduleResolution: "node"` (`node10`), `target: "ES5"`, `baseUrl` used for path lookups, and `esModuleInterop: false`. If `pnpm type-check` reports a config error, update that option. A project still on the template's `tsconfig.json` is not affected.
- **Editors.** TypeScript 7 does not ship the old `tsserver.js`. VS Code's built-in TypeScript is unaffected. Anyone who switched VS Code to "Use Workspace Version" (or set `typescript.tsdk` in `.vscode/settings.json`) should switch back, or install the TypeScript 7 VS Code extension.
- **Tools that import the `typescript` package.** `next build` works with TypeScript 7 and still fails on type errors. Other tools that load the TypeScript JS API (some ESLint and codegen plugins) may not support 7 yet. The template has none. Check your own before adopting.

## Verification

```bash
pnpm silent:type-check
pnpm silent:build
grep -rn "tsgo\|type-check:tsc\|native-preview" package.json .github/   # no output
```

To confirm the build still catches type errors, add `const x: number = "a";` to any `.ts` file: both `pnpm type-check` and `pnpm build` should fail (the build prints `Failed to type check`). Remove the line afterwards.

## AGENTS.md Update

No changes needed. `AGENTS.md` points at `pnpm silent:type-check`, which still works. If the project's `AGENTS.md` (or `CLAUDE.md`) mentions `tsgo` or `type-check:tsc`, update it to say `pnpm type-check` runs TypeScript 7's `tsc`.
