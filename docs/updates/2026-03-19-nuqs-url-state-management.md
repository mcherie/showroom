# Pattern: nuqs for Type-Safe URL State Management

**Date:** March 19, 2026
**Affects:** Any page with filters, search, pagination, or shareable view state

## The Problem

Managing URL search params in Next.js App Router is tedious and error-prone. The typical approach involves `useRouter`, `useSearchParams`, manual serialization, and a custom `updateParams` helper — all without type safety. URLs become the source of truth for filter state but the code doesn't enforce the contract.

Common issues:
- Manual string parsing with no validation
- Stale `searchParams` after shallow updates
- `basePath` prop drilling for reusable filter components
- No server-side access to parsed params in RSCs
- URL state and component state falling out of sync

## The Solution

[nuqs](https://nuqs.dev/) provides a `useState`-like API that automatically syncs with URL query parameters. Type-safe parsers ensure the URL contract is enforced end-to-end, from server components to client filters.

6 kB gzipped. Works with Next.js App Router, Pages Router, Remix, React Router, and TanStack Router.

## Setup

### 1. Install

```bash
pnpm add nuqs
```

### 2. Add the adapter to providers

```tsx
// src/app/providers.tsx
import { NuqsAdapter } from "nuqs/adapters/next/app";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NuqsAdapter>
      {/* other providers */}
      {children}
    </NuqsAdapter>
  );
}
```

### 3. Define parsers (shared between server and client)

```typescript
// src/app/(authenticated)/requests/_lib/search-params.ts
import {
  createSearchParamsCache,
  parseAsArrayOf,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs/server";

const statusValues = [
  "new",
  "issued",
  "in_progress",
  "in_review",
  "resolved",
  "on_hold",
  "declined",
] as const;

export type StatusValue = (typeof statusValues)[number];

const viewValues = ["mine", "all", "unassigned"] as const;

export type ViewValue = (typeof viewValues)[number];

export const requestFilterParsers = {
  view: parseAsStringLiteral(viewValues),
  status: parseAsArrayOf(parseAsStringLiteral(statusValues)),
  project: parseAsString,
};

// Server-side cache for RSC access
export const requestSearchParamsCache =
  createSearchParamsCache(requestFilterParsers);
```

### 4. Use in client components

```tsx
"use client";

import { useQueryStates } from "nuqs";
import { requestFilterParsers, type ViewValue } from "../_lib/search-params";

export function InboxFilters({ defaultView = "mine" }: { defaultView?: ViewValue }) {
  const [filters, setFilters] = useQueryStates(
    {
      ...requestFilterParsers,
      view: requestFilterParsers.view.withDefault(defaultView),
    },
    { shallow: true, scroll: false },
  );

  // filters.view is typed as ViewValue
  // filters.status is typed as StatusValue[] | null
  // filters.project is typed as string | null

  // Clear all filters
  const handleClear = () => setFilters(null);

  // Update one filter
  const handleViewChange = (v: ViewValue) => setFilters({ view: v });
}
```

### 5. Use in server components (optional)

```tsx
// In a page.tsx server component
import { requestSearchParamsCache } from "./_lib/search-params";

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { view, status, project } = await requestSearchParamsCache.parse(
    await searchParams,
  );
  // Fully typed, validated values — no manual parsing
}
```

## Key Concepts

**Parsers** define the type contract: `parseAsString`, `parseAsInteger`, `parseAsBoolean`, `parseAsArrayOf()`, `parseAsStringLiteral()`, `parseAsJson()`, etc.

**`useQueryState`** — single param, like `useState` for one URL key.

**`useQueryStates`** — multiple params in one hook, batched updates (one URL push per `setFilters` call).

**`withDefault()`** — provides a fallback when the param is missing from the URL. Without it, the value is `null` when absent.

**`shallow: true`** — updates the URL without triggering a server-side navigation. Use for filters that only affect client-side rendering.

**`createSearchParamsCache`** — server-side parser that validates `searchParams` in RSCs using the same parsers as the client.

## Testing

Parser definitions are pure functions — test them directly:

```typescript
import { requestFilterParsers } from "./search-params";

describe("requestFilterParsers", () => {
  it("parses valid status values", () => {
    const result = requestFilterParsers.status.parseServerSide("new,issued");
    expect(result).toEqual(["new", "issued"]);
  });

  it("rejects invalid status values", () => {
    const result = requestFilterParsers.status.parseServerSide("invalid");
    expect(result).toBeNull();
  });
});
```

For component tests, nuqs provides a testing adapter:

```typescript
import { NuqsTestingAdapter } from "nuqs/adapters/testing";

render(
  <NuqsTestingAdapter searchParams="?view=all&status=new,issued">
    <InboxFilters />
  </NuqsTestingAdapter>
);
```
