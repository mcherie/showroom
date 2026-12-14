# Named Silent Scripts & tsgo Type Checking

> **Partly superseded (December 8, 2026):** the tsgo half of this update is replaced by [TypeScript 7 Replaces the tsgo Preview](2026-12-08-typescript-7.md) (U34). If you haven't adopted this update yet, apply only the named silent scripts below, then follow U34 for type checking. Skip the tsgo section.

Two DX improvements for AI-assisted development workflows.

## Named silent scripts

The generic `pnpm silent "label" "command"` wrapper has been supplemented with named scripts that can be individually whitelisted in Claude Code's permission system:

```bash
pnpm silent:type-check
pnpm silent:lint
pnpm silent:test
pnpm silent:build
```

**Why:** The generic wrapper accepts arbitrary commands, so whitelisting it is too permissive. Named scripts give fine-grained permission control — allow `pnpm silent:type-check` without allowing `pnpm silent "anything" "rm -rf /"`. The generic `pnpm silent` remains available for ad-hoc use.

## tsgo for type checking

Type checking now uses `tsgo` (TypeScript 7 native compiler, written in Go) instead of `tsc`. It's a drop-in replacement that reads the same `tsconfig.json`.

```bash
pnpm type-check        # tsgo --noEmit (fast, local dev + Claude Code)
pnpm type-check:tsc    # tsc --noEmit (correctness authority, used in CI)
```

**Benchmark on this project:** 1.1s (tsgo) vs 2.9s (tsc) — ~2.6x faster.

**CI strategy:** CI runs `type-check:tsc` only — since `@typescript/native-preview` is a nightly dev build, `tsc` serves as the correctness backstop. tsgo is the fast path for local iteration.

**Package:** `@typescript/native-preview` (dev dependency). Compatible with TypeScript 5.9 semantics.
