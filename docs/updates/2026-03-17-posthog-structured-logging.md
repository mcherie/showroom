# Update: PostHog Structured Logging via OpenTelemetry

**Date:** March 17, 2026
**Affects:** New files `instrumentation.ts`, `src/lib/logger.ts`

## Summary

Server-side structured logging that sends log records to PostHog via the OpenTelemetry OTLP protocol. Logs are queryable in PostHog alongside existing analytics events.

## What Was Added

- **`instrumentation.ts`** — Next.js server instrumentation hook that initializes an OpenTelemetry log provider at startup. Sends batched log records to PostHog's OTLP endpoint with service metadata (name, version, environment, git info).
- **`src/lib/logger.ts`** — Drop-in logging utility with `log()`, `warn()`, `error()`, and `flushLogs()`. Emits OTel records in all environments; also writes to console in development.

## Usage

```typescript
import { log, warn, error } from "@/lib/logger";

// Simple message
log("[auth] User signed in");

// With structured attributes (last argument)
log("[ai] Model response", { feature: "ai", action: "completion", userId });

// Warning
warn("[sync] Retry attempt", { feature: "sync", attempt: 3 });

// Error (Error objects are formatted automatically)
error("[payment] Charge failed", err, { feature: "billing", userId });
```

For Server Actions and Route Handlers, flush pending logs before the response completes:

```typescript
import { after } from "next/server";
import { flushLogs } from "@/lib/logger";

export async function myServerAction() {
  log("[action] Processing", { feature: "orders" });
  // ... do work ...
  after(flushLogs);
  return result;
}
```

## Adopting Into an Existing Project

If your project was created from this template before this update, add these changes manually:

### 1. Install dependencies

```bash
pnpm add @opentelemetry/api-logs@^0.212.0 @opentelemetry/exporter-logs-otlp-http@^0.212.0 @opentelemetry/resources@^2.5.1 @opentelemetry/sdk-logs@^0.212.0
```

### 2. Copy files

Copy these two files from the template into your project:

- `instrumentation.ts` (project root) — update the `"service.name"` value to match your project
- `src/lib/logger.ts` — update the `LOGGER_NAME` constant to match your project

### 3. Update `.env.example`

Add the optional OTLP override:

```bash
# Optional: Override the OTLP logs endpoint (defaults to ${NEXT_PUBLIC_POSTHOG_HOST}/i/v1/logs)
# POSTHOG_OTLP_LOGS_URL=https://us.i.posthog.com/i/v1/logs
```

No changes to `.env` are needed — the endpoint is auto-derived from `NEXT_PUBLIC_POSTHOG_HOST`.

### 4. Verify

```bash
pnpm type-check  # OTel types resolve
pnpm build       # instrumentation.ts discovered without errors
```

## Environment Behavior

| Environment | OTel Logs | Console Output |
|-------------|-----------|----------------|
| Production (with key) | Sent to PostHog | Silent |
| Preview (with key) | Sent to PostHog | Silent |
| Local dev (with key) | Sent to PostHog | Also writes to console |
| Local dev (no key) | Skipped | Also writes to console |
| Build time | Skipped | N/A |

## No Config Changes Required

Next.js auto-discovers `instrumentation.ts` at the project root. No changes to `next.config.ts` are needed.
