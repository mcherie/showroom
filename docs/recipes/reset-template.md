# Resetting the Template for a New Project

This guide walks through removing the Hot Takes demo implementation to start fresh with a clean Next.js template. Follow these steps when beginning a new project.

## Quick Start (TL;DR)

```bash
# 1. Remove demo dependencies
pnpm remove redis nanoid

# 2. Delete demo files
rm -rf src/app/actions/hot-takes.ts
rm -rf src/app/actions/__tests__/hot-takes.test.ts
rm -rf src/app/about
rm -rf src/components/hot-takes
rm -rf src/hooks
rm -rf src/lib/redis.ts
rm -rf scripts/check-env.sh

# 3. Revert dev script to remove env check
# In package.json, change "dev" back to: "next dev --turbopack"

# 4. Reset the home page (see Step 4 below)

# 5. Clean up environment
# Remove REDIS_URL from .env.example and .env.local
```

---

## Detailed Steps

### Step 1: Remove Demo Dependencies

Uninstall the Redis client and nanoid (used for generating IDs):

```bash
pnpm remove redis nanoid
```

### Step 2: Delete Demo Files

Remove the Hot Takes implementation files:

```bash
# Server Actions
rm src/app/actions/hot-takes.ts
rm src/app/actions/__tests__/hot-takes.test.ts

# About page
rm -rf src/app/about

# Components
rm -rf src/components/hot-takes

# Hooks
rm -rf src/hooks

# Redis client
rm src/lib/redis.ts

# Environment validation script
rm scripts/check-env.sh
```

### Step 3: Revert the Dev Script

The `dev` script in `package.json` runs the env check before starting. Remove it since there's no longer a Redis requirement:

```diff
  "scripts": {
-   "dev": "./scripts/check-env.sh && next dev --turbopack",
+   "dev": "next dev --turbopack",
  }
```

### Step 4: Clean Up Environment Variables

**`.env.example`** - Remove the Redis URL:

```diff
  # Analytics - PostHog
  NEXT_PUBLIC_POSTHOG_KEY=phc_your_project_api_key
  NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
-
- # Redis - Hot Takes Board
- REDIS_URL=redis://localhost:6379
```

**`.env.local`** - Remove any `REDIS_URL` entry if present.

### Step 5: Reset the Home Page

Replace `src/app/page.tsx` with a clean starting point:

```tsx
export default function Home() {
  return (
    <div className="container mx-auto max-w-2xl py-8">
      <div className="mb-8">
        <h1 className="mb-2 font-bold text-3xl">Your App Name</h1>
        <p className="text-muted-foreground">
          Your app description goes here.
        </p>
      </div>

      {/* Your content here */}
    </div>
  );
}
```

### Step 6: Reset the Loading State

Replace `src/app/loading.tsx` with a simple spinner:

```tsx
export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-32 w-32 animate-spin rounded-full border-primary border-b-2" />
    </div>
  );
}
```

### Step 7: Update the Header

Edit `src/components/header.tsx` to remove the About link:

```tsx
import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function Header() {
  return (
    <header className="border-border border-b bg-background">
      <div className="container mx-auto flex h-16 max-w-2xl items-center justify-between">
        <Link href="/" className="font-semibold text-lg hover:text-primary">
          Your App Name
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
```

### Step 8: Update Metadata

Edit `src/app/layout.tsx` to update the site metadata:

- Change the `title` in `generateMetadata()`
- Update the `description`
- Update OpenGraph and Twitter card content
- Replace `/images/og-image.png` with your own image

### Step 9: Update AGENTS.md

Edit `AGENTS.md` to contain only stack/architecture details relevant to your project:

1. **Remove demo references** - Delete mentions of Hot Takes, the demo, and `reset-template.md`
2. **Update Project Overview** - Describe your actual project
3. **Keep architecture patterns** - The Server Actions section, and the styling and TypeScript sections in `docs/conventions.md`, are still relevant
4. **Add project-specific guidance** - Document your domain models, API patterns, and conventions

The goal is a lean file that helps AI agents understand your codebase without demo cruft.

### Step 10: Verify the Cleanup

Run the verification commands to ensure everything still works:

```bash
pnpm type-check  # TypeScript compilation
pnpm lint        # Biome linting
pnpm test        # Run tests
pnpm build       # Production build
```

### Step 11: Clean the Git History (Optional)

If you want a fresh git history:

```bash
# Option A: Squash into a single commit
git checkout --orphan fresh-start
git add -A
git commit -m "Initial commit from Next.js template"
git branch -D main
git branch -m main

# Option B: Just commit the cleanup
git add -A
git commit -m "chore: reset template for new project"
```

---

## What's Left After Cleanup

After following these steps, you'll have a clean template with:

### Core Infrastructure
- ✅ Next.js 16 with App Router
- ✅ React 19 with React Compiler
- ✅ TypeScript (strict mode)
- ✅ Tailwind CSS v4 with dark mode
- ✅ Biome for linting/formatting

### UI Components (shadcn/ui)
- `Button`, `Input`, `Textarea`, `Label`
- `Form` (react-hook-form integration)
- `Card` (and related components)
- `Toggle`, `ToggleGroup`
- `Skeleton` (loading states)
- `Sonner` (toast notifications)

### Patterns Ready to Use
- **Server Actions** - Use `withActionHandler` from `src/app/actions/shared/utils.ts`
- **TanStack Query** - Configured in `src/app/providers.tsx` (60s stale time, DevTools in dev)
- **PostHog Analytics** - Client and server-side tracking ready
- **Form Validation** - react-hook-form + zod pattern

### Testing Setup
- Vitest configured
- React Testing Library
- Example tests in `src/app/actions/shared/__tests__/`

---

## Adding Your Own Features

### Adding a Server Action

```typescript
// src/app/actions/your-feature.ts
"use server";

import { withActionHandler } from "./shared/utils";

export async function yourAction(data: YourData) {
  return withActionHandler(async () => {
    // Your logic here
    return result;
  });
}
```

### Adding TanStack Query Hooks

```typescript
// src/hooks/use-your-feature.ts
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { yourAction, getYourData } from "@/app/actions/your-feature";

export function useYourData() {
  return useQuery({
    queryKey: ["your-data"],
    queryFn: async () => {
      const result = await getYourData();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
  });
}
```

### Adding New shadcn/ui Components

```bash
pnpm dlx shadcn@latest add [component-name]
```

---

## Reference: Removed Files

For reference, here are all the demo-specific files that were removed:

```
scripts/
└── check-env.sh                    # Environment validation script
src/
├── app/
│   ├── about/page.tsx              # About page
│   └── actions/
│       ├── hot-takes.ts            # Hot Takes server actions
│       └── __tests__/
│           └── hot-takes.test.ts   # Hot Takes tests
├── components/
│   └── hot-takes/
│       ├── index.ts
│       ├── new-take-form.tsx
│       ├── sort-toggle.tsx
│       ├── take-card.tsx
│       ├── take-card-skeleton.tsx
│       └── takes-list.tsx
├── hooks/
│   ├── use-hot-takes.ts
│   └── use-session-id.ts
└── lib/
    └── redis.ts                    # Redis client
```

Also revert in `package.json`: the `"dev"` script from `"./scripts/check-env.sh && next dev --turbopack"` back to `"next dev --turbopack"`.
