# Add c15t Cookie Consent with PostHog Integration

**Date:** 2026-03-25
**Issue:** #7

## What Changed

Cookie consent management via [c15t](https://c15t.com/) is now integrated with PostHog analytics. PostHog operates in cookieless mode until the user grants consent, ensuring GDPR/CCPA compliance out of the box.

## Migration Steps

### 1. Install dependency

```bash
pnpm add @c15t/nextjs
```

### 2. Update PostHog init

In `instrumentation-client.ts`, add `cookieless_mode` to the PostHog config:

```typescript
posthog.init(posthogKey, {
  // ...existing options
  cookieless_mode: "on_reject", // No cookies until user grants consent
});
```

### 3. Create ConsentManager component

Add `src/components/consent-manager.tsx` — see the file in this repo for the full implementation. Key points:
- Uses `mode: "offline"` by default (no backend needed)
- Uses `ConsentManagerCallbacks` from `@c15t/nextjs/client` to wire consent to PostHog opt-in/opt-out
- Conditionally switches to `mode: "c15t"` when `NEXT_PUBLIC_C15T_URL` is set

### 4. Wrap app in ConsentManager

In `src/app/providers.tsx`, import and wrap children with `<ConsentManager>`:

```typescript
import ConsentManager from "@/components/consent-manager";

// Inside ThemeProvider:
<ConsentManager>{children}</ConsentManager>
```

### 5. Add c15t rewrite (optional, only for hosted mode)

In `next.config.ts`, add a conditional rewrite for the c15t backend:

```typescript
...(c15tUrl
  ? [{ source: "/api/c15t/:path*", destination: `${c15tUrl}/:path*` }]
  : []),
```

### 6. Update environment

In `.env.example`, add (commented out by default):

```bash
# Cookie Consent - c15t (optional: omit to use offline/cookie-only mode)
# NEXT_PUBLIC_C15T_URL=https://your-c15t-instance.example.com
```

## Breaking Changes

None. PostHog continues to work without a c15t backend — offline mode stores consent in cookies locally.
