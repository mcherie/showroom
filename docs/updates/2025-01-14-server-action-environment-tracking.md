# Update: Server Action Error Environment Tracking

**Date:** January 14, 2025
**Affects:** `src/app/actions/shared/utils.ts`

## Summary

Add environment context to `server_action_error` PostHog events to distinguish local development errors from production.

## The Problem

Server action errors logged to PostHog have no environment indicator, making it impossible to filter out localhost errors from production dashboards.

## The Solution

Add `environment` and `vercelEnv` properties to the error capture:

```typescript
// In withActionHandler error capture, add these properties:
posthog.capture({
  distinctId: distinctId ?? "anonymous",
  event: "server_action_error",
  properties: {
    error: error instanceof Error ? error.message : "Unknown error",
    stack: error instanceof Error ? error.stack : undefined,
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,           // ADD THIS
    vercelEnv: process.env.VERCEL_ENV ?? null,   // ADD THIS
    ...(distinctId ? {} : { isAnonymous: true }),
  },
});
```

## Property Values by Environment

| Environment | `environment` | `vercelEnv` |
|-------------|---------------|-------------|
| Local dev (`pnpm dev`) | `"development"` | `null` |
| Vercel Preview | `"production"` | `"preview"` |
| Vercel Production | `"production"` | `"production"` |
| Tests | `"test"` | `null` |

## PostHog Filtering

After this update, filter errors in PostHog:

- **Exclude local dev:** `environment != "development"`
- **Production only:** `vercelEnv = "production"`
- **Non-Vercel environments:** `vercelEnv is not set`

## Test Updates

Update any tests that assert on the PostHog capture call to include the new properties:

```typescript
expect(mockPostHog.capture).toHaveBeenCalledWith({
  distinctId: "anonymous",
  event: "server_action_error",
  properties: {
    error: "Test error",
    stack: expect.any(String),
    timestamp: expect.any(String),
    environment: "test",      // ADD THIS
    vercelEnv: null,          // ADD THIS
    isAnonymous: true,
  },
});
```
