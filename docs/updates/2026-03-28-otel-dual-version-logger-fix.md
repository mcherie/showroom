# Update: Fix OTel Logger Dual-Version No-Op

**Date:** March 28, 2026
**Affects:** `instrumentation.ts`, `src/lib/logger.ts`
**PR:** #14

## Problem

Server logs were silently dropping in production on Vercel. The `log()`, `warn()`, and `error()` calls appeared to work (no errors thrown) but nothing reached PostHog.

**Root cause:** When multiple versions of `@opentelemetry/api-logs` are installed (common with transitive dependencies from other OTel packages), the global API singleton splits across module instances. `register()` called `logs.setGlobalLoggerProvider()` on one instance, but `logger.ts` called `logs.getLogger()` on a different instance — which returned a no-op logger that silently discarded all log records.

## What Changed

### `instrumentation.ts`

- **LoggerProvider created at module scope** instead of inside async `register()`. This makes it available for direct import immediately, not gated behind the instrumentation lifecycle.
- `register()` is now synchronous and only calls `logs.setGlobalLoggerProvider()` to register the already-created provider.
- Provider uses empty `processors: []` when PostHog key is missing (build time / local dev without key) instead of early-returning.

### `src/lib/logger.ts`

- **Bypasses the global OTel API entirely.** Instead of `logs.getLogger()`, uses `require("../../instrumentation")` to get the LoggerProvider directly and calls `.getLogger()` on it.
- **Caches the resolved logger** so the `require()` lookup only happens once.
- `flushLogs()` simplified — no null check needed since `loggerProvider` is always a `LoggerProvider` instance (not `null`).

## Adopting Into an Existing Project

If your project has the March 17 logging setup, replace both files from the template. The public API (`log`, `warn`, `error`, `flushLogs`) is unchanged — no call-site updates needed.

**Key change to watch for:** If your `instrumentation.ts` exports `loggerProvider` as `let ... | null`, update it to `const loggerProvider = new LoggerProvider(...)`. Any code that checked `if (loggerProvider)` before flushing can drop the null check.
