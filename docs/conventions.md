# Code Conventions

Stack conventions for the app code: styling, components, data fetching, forms, TypeScript, file layout and tooling. The root `AGENTS.md` points here, so read this before adding UI, a form, a route or a dependency. This file is not loaded into memory every session.

## Architecture Patterns

### Cookie Consent (c15t)

Uses [c15t](https://c15t.com/) for GDPR/CCPA-compliant cookie consent management, integrated with PostHog analytics.

**How it works:**
- PostHog initializes with `cookieless_mode: "on_reject"` — no cookies until user consents
- `ConsentManager` component in `src/components/consent-manager.tsx` wraps the app via `providers.tsx`
- `ConsentManagerCallbacks` wires consent decisions to `posthog.opt_in_capturing()` / `posthog.opt_out_capturing()`
- Runs in **offline mode** by default (cookie-only, no backend needed)
- Set `NEXT_PUBLIC_C15T_URL` to enable hosted c15t backend mode with geo-location support

**Adding consent categories:** Add to the `consentCategories` array in `consent-manager.tsx` and handle in the `onConsentSet` callback.

### Styling System

Uses **Tailwind CSS v4** with CSS-first configuration:

- All theme configuration is in `src/app/globals.css` using `@theme` directive
- Colors use **OKLCH color space** for perceptual uniformity
- Dark mode uses class-based switching (`.dark` class)
- Biome automatically sorts Tailwind classes via `useSortedClasses` rule
- Custom utility `cn()` in `src/lib/style-utils.ts` merges class names

**Note:** Biome's `noUnknownAtRules` is disabled because Tailwind v4 uses custom at-rules (`@theme`, `@custom-variant`, `@apply`) that aren't standard CSS.

### shadcn/ui Components

- Configuration in `components.json` uses **New York style**
- Utility imports point to `@/lib/style-utils` (not default `@/lib/utils`)
- Only install components that are actually used in the codebase
- When adding new components: `pnpm dlx shadcn@latest add component-name`

### React Query Patterns

TanStack Query is configured in `src/app/providers.tsx` with sensible defaults (60s stale time, DevTools in dev mode).

**For data fetching with caching:**
- Use `useQuery` for fetching data
- Use `useMutation` for mutations with optimistic updates
- See `src/hooks/use-hot-takes.ts` for patterns (optimistic updates, cache invalidation)

**For simple form submissions:**
- Call Server Actions directly from components
- Use `useState` for loading states
- Use `toast` from `sonner` for success/error feedback

### Form Validation

Forms use react-hook-form + zod + shadcn/ui Form component:

```typescript
const schema = z.object({
  field: z.string().min(2, { message: "Error message" })
});

const form = useForm({
  resolver: zodResolver(schema),
  defaultValues: { /* ... */ }
});
```

### TypeScript Configuration

Strict mode enabled with additional safety checks:
- `noUncheckedIndexedAccess: true` - Array access returns `T | undefined`
- `noUnusedLocals: true` - Enforce no unused variables
- `noUnusedParameters: true` - Enforce no unused function parameters
- `noFallthroughCasesInSwitch: true` - Require break/return in switch cases

**When accessing arrays, always check for undefined:**
```typescript
const item = array[0];
if (item) {
  // Use item safely
}
```

### File Organization

**Components:**
- `src/components/ui/` - shadcn/ui components only
- `src/components/` - App-wide shared components
- Co-locate feature-specific components with routes when not reused

**Server Actions:**
- `src/app/actions/[domain].ts` - Domain-specific actions
- `src/app/actions/shared/` - Shared utilities

**Tests:**
- Co-locate with source files: `foo.ts` → `foo.test.ts`
- Use `__tests__` directory for complex test suites


### Loading States

Use Next.js `loading.tsx` files for route-level loading:
- `src/app/loading.tsx` - Root loading spinner
- `src/app/[route]/loading.tsx` - Route-specific skeleton UI

### Metadata & SEO

Metadata is async in Next.js 16:
```typescript
export async function generateMetadata(): Promise<Metadata> {
  await connection(); // Required for async request APIs
  return { /* metadata */ };
}
```

## Tooling Specifics

### Biome (Linter & Formatter)

- Replaces ESLint + Prettier
- Auto-organizes imports (external → internal → relative)
- Auto-sorts Tailwind classes in `className`, `cn()`, and `cva()`
- Line width: 80 characters
- Indent: 2 spaces
- Console statements: Only `console.log` allowed (others trigger warnings)

### pnpm

- Package manager version specified in `package.json` `packageManager` field
- Must match the local pnpm version for proper operation
- Uses `.npmrc` for configuration (auto-install-peers, no shamefully-hoist)
- **Release cooldown (supply-chain guard):** `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080` (7 days). pnpm will not install a package version until it has been on the registry that long, giving compromised releases time to be caught and yanked before they reach us. Applies to direct and transitive deps. If a genuine hotfix is needed sooner, add it to `minimumReleaseAgeExclude`. Requires pnpm 10.16+.
