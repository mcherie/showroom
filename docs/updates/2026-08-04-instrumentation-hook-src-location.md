# Update: Move the Instrumentation Hook Into `src/`

**Date:** August 4, 2026 (verification check corrected September 14, 2026)
**Affects:** `instrumentation.ts` (moved to `src/instrumentation.ts`), `src/lib/logger.ts`, `README.md`
**Skip if:** your project has no `src/` directory (your `app/` sits at the repo root), or you removed the OTel logging setup from U09/U16

## Why

Next.js discovers the instrumentation hook by scanning exactly one directory: the parent of your `app/` (or `pages/`) directory. This template uses `src/app`, so that directory is `src/`. The hook file sat at the repo root, where it is never scanned, and the template shipped that way from U09 (2026-03-17) onward.

Nothing looked wrong, because the failure is silent by construction. Next records the outcome of that scan in a `hasInstrumentationHook` flag, and when the flag is false it simply omits `server/instrumentation.js` from `required-server-files.json`. At runtime the server does a bare `require()` of that path inside a `try/catch` that swallows `MODULE_NOT_FOUND`. A missing hook and a hook that has nothing to say are indistinguishable from the outside.

What kept it from surfacing is that Turbopack emitted `.next/server/instrumentation.js` anyway, at the exact path the runtime loads from. On a default (non-standalone) build the file is sitting there on disk, so `register()` runs and the misplacement costs nothing. The break only lands when the build output is traced:

| `output` in `next.config.ts` | Hook file present at runtime | `register()` runs |
|---|---|---|
| default (Vercel, `next start`) | yes, Turbopack emitted it in place | yes |
| `"standalone"` (Docker, Kubernetes) | no. Standalone copies only what the manifest lists | **no** |

So a project on this template works until the day someone adds `output: "standalone"` to containerize it, at which point startup instrumentation goes dark with no error, no warning, and no failed build. That is not hypothetical: it is how the bug was found, in a downstream fork that had migrated to self-hosted Kubernetes and put a storage health probe in `register()` that never printed.

Moving the file into `src/` makes the discovery succeed, which is the difference between the runtime finding the hook by luck and finding it by design.

## What Changed

### The file moved

```bash
git mv instrumentation.ts src/instrumentation.ts
```

Its contents are unchanged apart from the doc comment above `register()`, which previously asserted the file "is auto-discovered by Next.js 16+" without qualification. That claim was the thing that stopped anyone from checking. It now reads:

```typescript
/**
 * Next.js instrumentation hook for server-side OpenTelemetry logging.
 * Runs once at server startup, sending structured logs to PostHog via their
 * OTLP logs endpoint.
 *
 * Location matters: Next scans exactly one directory for this file, the parent
 * of app/. This project uses src/app, so the hook must stay at
 * src/instrumentation.ts. At the repo root it is never discovered and
 * register() silently never runs. See
 * docs/updates/2026-08-04-instrumentation-hook-src-location.md.
 */
```

### `src/lib/logger.ts` import paths

U16 has `logger.ts` reach the provider by importing the hook module directly, which means three specifiers move up one level. All three are `../../instrumentation` before and `../instrumentation` after:

```typescript
// 1. the cached-logger type (around line 40)
let cachedLogger: ReturnType<
  Awaited<typeof import("../instrumentation")>["loggerProvider"]["getLogger"]
> | null = null;

// 2. the synchronous resolve inside getOtelLogger()
const mod =
  typeof require !== "undefined" ? require("../instrumentation") : null;

// 3. the dynamic import inside flushLogs()
const { loggerProvider } = await import("../instrumentation");
```

### `README.md`

The project-structure block moves `instrumentation.ts` under `src/` and notes why the two instrumentation files live at different levels.

## Adopting Into an Existing Project

### 1. Confirm the update applies

```bash
ls src/app >/dev/null 2>&1 && ls instrumentation.ts >/dev/null 2>&1 \
  && echo "APPLIES: hook is at the root but app/ is in src/" \
  || echo "N/A"
```

### 2. Move the file

```bash
git mv instrumentation.ts src/instrumentation.ts
```

### 3. Repoint the importers

```bash
grep -rn "\.\./\.\./instrumentation" src/
```

Every hit is a file that reached the hook from `src/lib/`, so each `../../instrumentation` becomes `../instrumentation`. In the stock template that is three specifiers, all in `src/lib/logger.ts` (snippets above). If your fork moved `logger.ts` to a different depth, adjust the relative path to match rather than copying `../` literally.

Forks with a test that mocks the module by path need the same edit. Check with:

```bash
grep -rn "instrumentation" src/**/__tests__/ vitest.setup.ts
```

### 4. Verify (see below), then commit

The move and the import edits must land in the same commit. A moved file with stale importers fails type-check, and repointed imports without the move fail at runtime.

## Verification

The authoritative check is whether Next's build detection found the hook, which shows up as a files-list entry for the compiled hook in the build manifest:

```bash
pnpm build
grep -c '"\.next/server/instrumentation\.js"' .next/required-server-files.json
```

This prints `0` before the change and `1` after. That entry is the whole bug: its absence means `hasInstrumentationHook` was false and the hook is excluded from anything that traces the build output. (A bare `grep -c instrumentation` is not a reliable check on current Next.js: it also matches the unrelated `instrumentationClientInject` and `instrumentationClientRouterTransitionEvents` keys, which are present either way, so it returns `2` without the hook and `3` with it rather than `0`/`1`.)

Then confirm the standard gates still pass:

```bash
pnpm silent:type-check
pnpm silent:test
pnpm silent:build
```

For end-to-end proof, start the built server and watch for the hook's own startup line:

```bash
pnpm start
```

`[OpenTelemetry] Log provider initialized → ...` appears at startup (or the `registered without exporter` warning if `NEXT_PUBLIC_POSTHOG_KEY` is unset). Before the change, on a standalone build, neither line ever printed.

## Gotchas

- **`instrumentation-client.ts` is not affected and should stay where it is.** It resolves through a compiler alias that lists both `src/instrumentation-client` and `instrumentation-client` (see `next/dist/build/create-compiler-aliases.js`), so either location works. The two files having different placement rules is genuinely confusing, and it is why this bug survived: the client file at the root works fine, which makes the server file at the root look fine too.
- **Turbopack and webpack fail differently.** Under Turbopack the misplaced hook is still emitted, so default builds work by accident. Under `--webpack` there is no entry to emit at all and the hook is dead in every output mode. If your fork builds with webpack, this update fixes a live break rather than a latent one.
- **This does not change what leaves your app.** The `LoggerProvider`, its batch processor, and the OTLP exporter are all built at module scope (U16), and `logger.ts` imports the module directly, so the first server-side `log()` call has always started the export. `register()` adds `setGlobalLoggerProvider` on that same provider instance. No second exporter, no duplicate records.

## Relationship to U16

U16 (2026-03-28) fixed server logs silently dropping on Vercel, and attributed it to multiple `@opentelemetry/api-logs` copies splitting the global API singleton so that `logs.getLogger()` returned a no-op.

That diagnosis is worth re-reading now. A hook that never registers produces the same symptom by a simpler route: `register()` is the only caller of `logs.setGlobalLoggerProvider()`, so if it never ran, the global was never set and `logs.getLogger()` returned a no-op for that reason alone. Given the hook has been misplaced since U09, the dual-version explanation may have been a plausible theory for a problem whose actual cause was the file's location.

**Keep U16's implementation regardless.** Having `logger.ts` hold the provider by direct import rather than through the global API is what kept PostHog logging working through this entire period, and it remains the more robust shape: logging no longer depends on the hook running at all. This update restores `register()` as a usable place for startup work, which is what it was missing.

## CLAUDE.md Update

No changes needed. CLAUDE.md does not reference the instrumentation hook's path. The location and the reason for it are documented at the top of `src/instrumentation.ts` and in the README's project-structure block, both updated here.
