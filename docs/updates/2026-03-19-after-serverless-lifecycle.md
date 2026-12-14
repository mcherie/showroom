# Pattern: `after()` for Serverless Lifecycle Management

**Date:** March 19, 2026
**Affects:** Server Actions, Route Handlers, Webhook processors

## The Problem

Serverless functions freeze immediately after the response is sent. Any fire-and-forget async work — log flushing, analytics events, queue drains, PostHog shutdown — gets silently dropped. This is especially insidious because it works locally (Node.js keeps running) but fails in production (Vercel kills the process).

Common symptoms:
- Missing logs in PostHog/OTel despite no errors
- Analytics events that never arrive
- Sync queues that stop mid-drain
- `posthog.shutdown()` that never completes

## The Solution

Next.js provides `after()` from `next/server` which extends the serverless invocation lifetime via `waitUntil`. Work scheduled with `after()` runs *after* the response is sent to the client but *before* the function freezes.

```typescript
import { after } from "next/server";
```

## Usage Patterns

### Server Actions — flush logs

```typescript
import { after } from "next/server";
import { flushLogs } from "@/lib/logger";

export async function myAction(data: FormData) {
  return withActionHandler(async () => {
    log("[action] Processing", { feature: "orders" });
    // ... do work ...
    after(flushLogs);
    return result;
  });
}
```

### Route Handlers — drain queues after webhook response

Always return 200 to the webhook sender immediately, then process in `after()`:

```typescript
import { after } from "next/server";

export async function POST(request: Request) {
  const payload = await request.json();
  storeRawEvent(payload); // persist before processing

  after(async () => {
    await processWebhookEvent(payload);
    await drainSyncQueue();
    await flushLogs();
  });

  return Response.json({ received: true });
}
```

### Callbacks — opportunistic work

When a callback confirms connectivity, schedule follow-up work:

```typescript
import { after } from "next/server";

export async function POST(request: Request) {
  const update = await request.json();
  await applyStatusUpdate(update);

  // Hub is reachable — good time to flush pending sync items
  after(async () => {
    await drainSyncQueue();
  });

  return Response.json({ ok: true });
}
```

## Rules

1. **Always `await` inside `after()` callbacks.** The callback must await async work so the promise is tracked by `waitUntil`. A fire-and-forget promise inside `after()` still gets dropped.

   ```typescript
   // ❌ Promise not tracked
   after(() => {
     drainQueue(); // fire-and-forget — still gets killed
   });

   // ✅ Promise tracked
   after(async () => {
     await drainQueue();
   });
   ```

2. **`after()` is not a retry mechanism.** If the work fails, it fails. Use it for best-effort cleanup, not critical business logic.

3. **Keep it fast.** `after()` extends the invocation but doesn't give you infinite time. Keep post-response work under a few seconds.

4. **Works in Route Handlers and Server Actions.** Does not work in client components or middleware.

## When to Use `after()` vs Direct `await`

| Scenario | Approach |
|----------|----------|
| Work the client needs to see | `await` before returning |
| Log flushing, analytics | `after()` |
| Queue drains, sync operations | `after()` |
| Webhook acknowledgment + processing | Return 200, process in `after()` |
| Critical data persistence | `await` before returning |

## Adopting This Pattern

Audit your codebase for fire-and-forget async calls that happen after the response:

```bash
# Find unhandled PostHog shutdowns
grep -r "posthog.shutdown()" --include="*.ts" -l

# Find floating promises in route handlers
grep -r "void " --include="*.ts" src/app/api/
```

Wrap each one in `after()` and ensure the callback uses `async/await`.
