# Drizzle ORM + Supabase on Vercel

How to configure Drizzle ORM with postgres.js when using the Supabase Vercel integration.

**Use case:** You're using Drizzle ORM (not the Supabase JS client) and deploying to Vercel with Supabase database branching.

## The Problem

The Supabase Vercel integration sets `POSTGRES_URL` in a format that postgres.js can't handle:

```
postgres://postgres:[password]@pooler.supabase.com:6543/postgres?options=reference%3D<ref>&sslmode=require&supa=base-pooler.x
```

postgres.js doesn't forward the `options` query param to Supavisor, so Supavisor can't identify which project to route to. Every query fails with:

```
XX000 FATAL: (ENOIDENTIFIER) no tenant identifier provided
```

The working format puts the project ref in the **username** instead:

```
postgres://postgres.<ref>:[password]@pooler.supabase.com:6543/postgres
```

## The Fix

Transform the URL at connection time. This handles both the integration format (production) and the username format (local dev) transparently:

```typescript
// src/db/index.ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const rawUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;

// The Supabase Vercel integration provides the project ref in the `options`
// query param, but postgres.js doesn't pass this to Supavisor.
// Fix: move the ref into the username (postgres.<ref>) and strip query params.
function fixSupabaseUrl(url: string): string {
  const refMatch = url.match(/options=reference%3D(\w+)/);
  const ref = refMatch?.[1];
  if (!ref) return url;
  return (
    url.replace(/\/\/postgres:/, `//postgres.${ref}:`).split("?")[0] ?? url
  );
}

const pooledUrl = rawUrl ? fixSupabaseUrl(rawUrl) : undefined;
if (!pooledUrl) {
  throw new Error("POSTGRES_URL or DATABASE_URL environment variable is not set");
}

// prepare: false is required for Supavisor Transaction mode (port 6543)
const queryClient = postgres(pooledUrl, { prepare: false });
export const db = drizzle(queryClient, { schema });
```

## Why This Works

- If the URL has `options=reference%3D<ref>`, the ref is moved into the username and query params are stripped
- If the URL already has the ref in the username (e.g. local `.env.local`), the function returns it unchanged
- Compatible with Supabase database branching -- the integration sets the correct ref per branch
- `prepare: false` is required because port 6543 is Supavisor Transaction mode, which doesn't support prepared statements

## Connection Modes

| Mode | Host | Port | `prepare: false`? |
|------|------|------|-------------------|
| Direct | `db.<ref>.supabase.co` | 5432 | No |
| Transaction pooler | `pooler.supabase.com` | 6543 | Yes |
| Session pooler | `pooler.supabase.com` | 5432 | No |

The Vercel integration uses the **Transaction pooler** (port 6543). Use `prepare: false` with this mode.
