# Next.js 16 Architectural Changes

> **Note**: Next.js 16 was released October 21, 2024. This appendix covers major changes from Next.js 15.

### Core Philosophy: Dynamic-by-Default

Next.js 16 inverts the previous caching model - **everything executes dynamically at request time unless explicitly cached**. This eliminates confusion from implicit caching and provides predictable behavior.

**Mental Model Shift:**
- **Next.js 15**: "Everything cached unless I make it dynamic"
- **Next.js 16**: "Everything dynamic unless I explicitly cache it"

```typescript
// Next.js 15: This was statically cached by default
export default async function Page() {
  const data = await fetch('/api/data')
  return <div>{data}</div>
}

// Next.js 16: This runs on EVERY request (dynamic)
export default async function Page() {
  const data = await fetch('/api/data')
  return <div>{data}</div>
}

// Next.js 16: Explicit opt-in to caching
export default async function Page() {
  'use cache'  // New directive for explicit caching
  const data = await fetch('/api/data')
  return <div>{data}</div>
}
```

### Critical Breaking Changes

#### 1. All Request APIs Are Now Async ⚠️

**This is the most impactful breaking change.** All dynamic functions that access request context must be awaited:

```typescript
// Next.js 15 - Direct access
export default function Page({ params, searchParams }) {
  const { id } = params  // Synchronous
  const { query } = searchParams  // Synchronous

  const cookieStore = cookies()  // Synchronous
  const headersList = headers()  // Synchronous
}

// Next.js 16 - MUST await (BREAKING CHANGE)
export default async function Page({ params, searchParams }) {
  const { id } = await params  // Promise
  const { query } = await searchParams  // Promise

  const cookieStore = await cookies()  // Promise
  const headersList = await headers()  // Promise
  const draft = await draftMode()  // Promise
}
```

**All affected APIs:**
- `params` - Route parameters
- `searchParams` - URL query parameters
- `cookies()` - Cookie store
- `headers()` - Request headers
- `draftMode()` - Draft mode status

**Why this change?**
Makes request APIs consistent with Next.js async model and enables better optimization.

**Migration impact:**
- Every route using these APIs needs updating
- Pages must become async functions
- Use codemods for automated migration

#### 2. fetch() No Longer Cached by Default

```typescript
// Next.js 15: Automatically cached
const data = await fetch('https://api.example.com/data')

// Next.js 16: NOT cached - fetched on every request
const data = await fetch('https://api.example.com/data')

// Next.js 16: Must explicitly opt-in
const data = await fetch('https://...', { cache: 'force-cache' })
```

### Cache Components: The New Caching Model

Cache Components replace implicit caching with explicit `"use cache"` directives, providing granular control over what gets cached.

#### Three Levels of Caching

```typescript
// 1. File-level caching (entire page)
'use cache'
export default async function Page() {
  // Everything in this file is cached
}

// 2. Component-level caching
export async function ProductList() {
  'use cache'
  const products = await getProducts()
  // This component is cached independently
}

// 3. Function-level caching
export async function getData() {
  'use cache'
  return await fetch('/api/data')
  // Function result is cached
}
```

#### Cache Lifetimes with Built-in Profiles

Next.js 16 provides standardized cache profiles for consistent behavior:

| Profile | Stale | Revalidate | Expire | Use Case |
|---------|-------|------------|--------|----------|
| `seconds` | 0 | 1 sec | 1 sec | Near real-time |
| `minutes` | 5 min | 1 min | 1 hour | Frequent updates |
| `hours` | 5 min | 1 hour | 1 day | Hourly updates |
| `days` | 5 min | 1 day | 1 week | Daily updates |
| `weeks` | 5 min | 1 week | 30 days | Weekly updates |
| `max` | 5 min | 30 days | 1 year | Stable content |

- **Stale**: How long clients use cached data without checking
- **Revalidate**: When to trigger background refresh
- **Expire**: When to force fresh content

```typescript
import { cacheLife, cacheTag } from 'next/cache'

// Using built-in profiles (recommended)
export default async function BlogPage() {
  'use cache'
  cacheLife('days')  // Use daily cache profile
  cacheTag('blog-posts')  // Enable targeted invalidation

  const posts = await getBlogPosts()
  return <BlogList posts={posts} />
}

// Custom timing with object syntax
export async function ProductPage() {
  'use cache'
  cacheLife({
    stale: 300,      // 5 minutes - serve without revalidation
    revalidate: 3600, // 1 hour - background refresh after
    expire: 86400,    // 1 day - force fresh after
  })
  cacheTag('products')

  const products = await getProducts()
  return <ProductGrid products={products} />
}

// Simpler custom timing (stale only)
async function getLiveInventory() {
  'use cache'
  cacheLife({ stale: 10 })  // 10 seconds, use defaults for rest

  return await db.inventory.findMany()
}
```

#### Private Caching for User-Specific Content

Use `'use cache: private'` to cache personalized content per-user, preventing data leakage between users while improving performance:

```typescript
// Per-user dashboard caching
async function getUserDashboard() {
  'use cache: private'  // Cached separately for each user
  cacheLife({ stale: 60 })  // Custom 60-second stale time

  const sessionId = (await cookies()).get('session-id')?.value
  return getPersonalizedData(sessionId)
}

// Personalized product recommendations
async function RecommendedProducts() {
  'use cache: private'
  cacheLife('minutes')  // Use built-in profile

  const user = await getUser()
  const recommendations = await getRecommendationsForUser(user.id)
  return <ProductGrid products={recommendations} />
}

// Prescription history (sensitive data)
async function PrescriptionHistory() {
  'use cache: private'  // Critical for user privacy
  cacheLife('hours')

  const user = await requireAuth()
  const prescriptions = await getPrescriptions(user.id)
  return <PrescriptionList items={prescriptions} />
}
```

**When to Use Private Caching:**
- ✅ Personalized recommendations
- ✅ User dashboards with computed data
- ✅ Order history
- ✅ Prescription records
- ❌ Shopping basket (use TanStack Query for optimistic updates)
- ❌ Frequently changing data (just leave dynamic)

### Cache Invalidation: Three Approaches

#### updateTag() - Immediate Invalidation
```typescript
'use server'
import { updateTag } from 'next/cache'

export async function updateProfile(data) {
  await db.update(data)
  updateTag('profile')  // Cache expires immediately, user sees changes
}
```

#### revalidateTag() - Stale-While-Revalidate
```typescript
import { revalidateTag } from 'next/cache'

// Next.js 15 (deprecated)
revalidateTag('products')

// Next.js 16 - Must specify cache lifetime
revalidateTag('products', 'hours')  // Built-in profile
revalidateTag('products', { revalidate: 3600 })  // Custom seconds
```

#### refresh() - For Uncached Data (Default in Next.js 16)

The most commonly used invalidation method in Next.js 16 since most data is uncached by default.

**What refresh() Does:**
1. Triggers a **client-side router refresh** (not a full page reload)
2. Invalidates the **Client-side Router Cache**
3. Re-renders all **Server Components** on the page
4. Re-fetches all **dynamic data** (uncached fetches)
5. Cached components (with `"use cache"`) stay fast and don't re-render

```typescript
'use server'
import { refresh } from 'next/cache'

export async function markAsRead(id: string) {
  await db.markAsRead(id)
  refresh()  // Syncs UI with new server state
}
```

**Key Insight**: `refresh()` is called **server-side in the Server Action**, not client-side. This is different from the old Next.js 15 pattern of calling `router.refresh()` from the client after a Server Action completes.

### TanStack Query + useOptimistic + refresh() Pattern

Our basket implementation uses React 19's `useOptimistic` for instant UI updates, with Server Actions handling mutations and `refresh()` syncing server state. This pattern works seamlessly with Next.js 16:

```typescript
// Server Action - Handles mutation AND server refresh
'use server'
import { refresh } from 'next/cache'

export async function updateBasketQuantityAction(itemId: string, quantity: number) {
  await db.basketItems.update(itemId, { quantity })

  // Server Action calls refresh() to sync any uncached server components
  refresh()

  return { success: true }
}

// Client Component - Optimistic UI updates
'use client'
import { useOptimistic, useTransition } from 'react'
import { useQueryClient } from '@tanstack/react-query'

export function BasketItem({ item }) {
  const [optimisticItem, setOptimisticItem] = useOptimistic(item)
  const [isPending, startTransition] = useTransition()
  const queryClient = useQueryClient()

  const handleQuantityChange = (newQuantity: number) => {
    startTransition(async () => {
      // 1. Instant UI update (optimistic)
      setOptimisticItem({ ...item, quantity: newQuantity })

      // 2. Call Server Action (includes refresh() call)
      await updateBasketQuantityAction(item.id, newQuantity)

      // 3. TanStack Query invalidation (client-side cache)
      queryClient.invalidateQueries({ queryKey: ['basket'] })

      // 4. Server Action's refresh() has already synced server state
      // No need for manual router.refresh()!
    })
  }

  return (
    <QuantityInput
      value={optimisticItem.quantity}
      onChange={handleQuantityChange}
      disabled={isPending}
    />
  )
}
```

**The Complete Flow:**
1. **User changes quantity** → Instant UI update (optimistic = show change immediately)
2. **Call Server Action** → Database update + `refresh()` call
3. **TanStack Query invalidates** → Client cache marked stale
4. **Server refresh syncs** → Any uncached server components get fresh data
5. **TanStack Query refetches** → Client gets authoritative server state

**Key Benefits:**
- User sees change instantly (optimistic update)
- Server Action handles both mutation and invalidation
- No manual `router.refresh()` needed on client
- TanStack Query and Server Components stay in sync
- Pattern scales to complex mutations

### "use cache" vs "use server" Relationship

These directives serve different purposes but work together:

```typescript
// "use server" - For mutations (write operations)
'use server'
export async function updateProduct(id: string, data: FormData) {
  await db.products.update(id, data)
  updateTag(`product-${id}`)  // Invalidate cache
}

// "use cache" - For reads (cacheable output)
async function ProductDetails({ id }) {
  'use cache'
  cacheTag(`product-${id}`)

  const product = await db.products.find(id)
  return <div>{product.name}</div>
}

// They complement each other:
// 1. "use cache" caches the read
// 2. "use server" performs the write
// 3. updateTag() invalidates the cache
// 4. Next request gets fresh data
```

### Impact on Our Architecture

#### TanStack Query Becomes MORE Valuable

With Next.js 16's dynamic-by-default behavior:

1. **No default caching conflict** - Server routes don't cache by default, so TanStack Query is the primary cache
2. **Clearer boundaries** - Server for initial fetch, TanStack Query for client state
3. **Less coordination needed** - Fewer server caches to invalidate

#### Migration Strategy for Our Basket Implementation

```typescript
// Current (Next.js 15) - Already good!
export default function Layout() {
  return <HeaderWithBasket />  // Client component with useBasket()
}

// Next.js 16 - No changes needed!
// Since we already moved to client-side basket, we're ahead of the curve
```

#### What Changes for Us

1. **Params in product pages** will need updating:
```typescript
// Before
export default function ProductPage({ params }) {
  const { slug } = params

// After
export default async function ProductPage({ params }) {
  const { slug } = await params
```

2. **Explicit caching for product pages**:
```typescript
export default async function ProductPage({ params }) {
  'use cache'  // Opt-in to caching
  cacheLife('hours')  // Products update hourly

  const { slug } = await params
  const product = await getProduct(slug)
  return <ProductDetails product={product} />
}
```

3. **No changes to basket** - Already client-side with TanStack Query!

### Performance Improvements

#### Turbopack: Now Stable and Default

Turbopack replaces webpack as the default bundler, delivering significant performance gains:

**Development:**
- **Up to 76.7% faster** local server startup
- **Up to 96.3% faster** code updates with Fast Refresh
- **Up to 45.8% faster** initial route compilation

**Production:**
- **2-5× faster** production builds
- Better dev/prod parity (outputs CSS files, not style injection)
- Single unified compiler graph (not separate client/server compilers)

**Enable file system caching for even faster restarts:**
```typescript
const nextConfig = {
  experimental: {
    turbopackFileSystemCacheForDev: true,
  },
}
```

#### Router and Navigation Enhancements

**Layout Deduplication:**
- When prefetching multiple URLs with shared layout, layout downloads **once** (not per link)
- Example: 50 product links = 1 layout download (not 50)

**Incremental Prefetching:**
- Only prefetches parts not already in cache
- Cancels requests when links leave viewport
- Re-prefetches on hover or viewport re-entry
- Works seamlessly with Cache Components

### Partial Prerendering (PPR) Evolution

PPR is now fully realized through Cache Components, enabling instant navigation with static shells:

```typescript
export default function Page() {
  return (
    <>
      {/* Static: Pre-rendered shell */}
      <h1>Product Page</h1>

      {/* Dynamic: Streams in at runtime */}
      <Suspense fallback={<Skeleton />}>
        <UserSpecificContent />
      </Suspense>
    </>
  )
}
```

**Required:** Dynamic content accessing `cookies()`, `headers()`, or `searchParams` must be wrapped in Suspense boundaries.

### Build Output and Diagnostics

#### Redesigned Terminal Output

```
▲ Next.js 16 (Turbopack)
✓ Compiled successfully in 615ms
✓ Collecting page data in 208ms
✓ Generating static pages in 239ms
```

**Development shows two phases:**
- **Compile**: Routing and compilation time
- **Render**: Code execution and React rendering

**Note:** Size metrics removed from build output - use Chrome Lighthouse or Vercel Analytics for actual performance measurement.

### React Compiler Support

Now stable but disabled by default while gathering performance data:

```typescript
const nextConfig = {
  reactCompiler: true,  // Enable React Compiler
}
```

Benefits:
- Automatic memoization
- Reduces re-renders
- Zero code changes required
- Eliminates manual `useMemo`/`useCallback`

### TanStack Query + Next.js 16 Synergy

The architectural changes in Next.js 16 actually **complement TanStack Query** better than Next.js 15:

**Why it's better:**
1. **No caching conflicts** - Server routes don't cache by default, TanStack Query becomes the primary cache
2. **Clear separation** - Server Components for initial fetch, TanStack Query for client state
3. **Simplified mental model** - One source of truth for user data (TanStack Query)
4. **Less invalidation** - Fewer server caches to coordinate with

**Pattern remains the same:**
```typescript
// Server Component - Initial data
export default async function Page() {
  const initialData = await fetchData()
  return <ClientComponent initialData={initialData} />
}

// Client Component - TanStack Query
'use client'
export function ClientComponent({ initialData }) {
  const { data } = useQuery({
    queryKey: ['data'],
    queryFn: fetchData,
    initialData,  // SSR data
  })
}
```

### Migration Considerations

**Minimal changes needed:**
1. **Update params/searchParams** to use await
2. **Add explicit caching** to product pages with `'use cache'`
3. **Update Node.js** to 20.9+ if needed
4. **Run codemods** for automated updates

**What stays the same:**
- TanStack Query setup unchanged
- Basket implementation already aligned
- Server Actions continue working
- Client Component patterns remain

### Key Insight

Next.js 16's dynamic-by-default philosophy complements TanStack Query well. Client-side caching via TanStack Query becomes the primary cache, with server-side `"use cache"` reserved for explicitly static content. This template is built on Next.js 16 from the start — the patterns above are the active conventions, not a migration target.

## Next.js 16 Decision Tree (Dynamic-by-Default)

### Data Fetching Strategy

```
What type of data are you working with?
│
├── PUBLIC/SHARED CONTENT
│   │
│   ├── Needs SEO? → Yes
│   │   │
│   │   ├── Rarely changes → Add "use cache" + cacheLife('max')
│   │   │   └── Examples: Product pages, marketing content, documentation
│   │   │
│   │   ├── Changes daily → Add "use cache" + cacheLife('days')
│   │   │   └── Examples: Blog posts, news articles
│   │   │
│   │   └── Changes frequently → Leave dynamic (default)
│   │       └── Examples: Live inventory, real-time pricing
│   │
│   └── Needs SEO? → No
│       │
│       └── Leave dynamic (default - no caching needed)
│           └── Examples: Admin lists, internal reports
│
└── USER-SPECIFIC DATA
    │
    ├── Needs optimistic updates? → Yes
    │   │
    │   └── Use TanStack Query (client-side)
    │       └── Examples: Shopping basket, user preferences, form submissions
    │
    ├── Needs real-time sync? → Yes
    │   │
    │   └── Leave dynamic (server) OR TanStack Query with refetchInterval (client)
    │       └── Examples: Live dashboards, notifications, chat
    │
    ├── Needs offline support? → Yes
    │   │
    │   └── Use TanStack Query with persistence
    │       └── Examples: Mobile-first features, field apps
    │
    └── Simple read-only data? → Yes
        │
        ├── Want to cache per-user? → Yes
        │   │
        │   └── Use "use cache: private" + cacheLife
        │       └── Examples: Personalized recommendations, user dashboard
        │
        └── No caching needed? → Yes
            │
            └── Leave dynamic (default)
                └── Examples: Notification counts, activity feeds
```

### Quick Decision Matrix: Next.js 16

| Scenario | Solution | Why |
|----------|----------|-----|
| Product catalog | `"use cache"` + `cacheLife('hours')` | SEO + explicit caching |
| Shopping basket | TanStack Query | Client-side optimistic updates |
| Blog posts | `"use cache"` + `cacheLife('days')` | SEO + daily updates |
| User dashboard | Leave dynamic OR TanStack Query | Fresh data + mutations |
| Marketing homepage | `"use cache"` + `cacheLife('max')` | Rarely changes |
| Live inventory | Leave dynamic (default) | Real-time accuracy |
| Admin panel | Dynamic + TanStack Query mutations | Fresh data + mutations |
| Documentation | `"use cache"` + `cacheLife('weeks')` | Very stable content |
| Search results | Dynamic (default) | Fresh results per query |
| User notifications | Dynamic + `refresh()` after mutations | Always current |
| Personalized content | `"use cache: private"` | Cached per-user |

### Key Differences from Next.js 15

| Next.js 15 | Next.js 16 |
|------------|------------|
| Static by default | Dynamic by default |
| Use `cookies()` to make dynamic | Use `"use cache"` to make static |
| `revalidatePath()` for updates | `refresh()` for uncached, `updateTag()` for cached |
| Implicit caching rules | Explicit caching with directives |
| Complex mental model | Simple: "It runs unless I cache it" |

## Cache Invalidation Decision Tree

Since Next.js 16 is **dynamic by default**, choosing the right invalidation method is crucial:

```
After a Server Action mutation, what should you use?
│
├── Is your data explicitly cached with "use cache"?
│   │
│   ├── NO (Most common - dynamic by default)
│   │   │
│   │   └── Use refresh()
│   │       └── Re-triggers ALL uncached data fetches on the page
│   │       └── Cached components stay fast
│   │       └── Example: Notification counts, live data
│   │
│   └── YES (Explicitly cached with "use cache")
│       │
│       ├── Need immediate update? (User sees their own changes)
│       │   │
│       │   └── Use updateTag()
│       │       └── Cache expires immediately
│       │       └── Read-your-own-writes semantics
│       │       └── Example: User profile updates
│       │
│       └── Eventual consistency OK? (Background refresh)
│           │
│           └── Use revalidateTag()
│               └── Stale-while-revalidate behavior
│               └── Requires cache profile ('hours', 'days', etc.)
│               └── Example: Blog posts, product catalogs
```

### Real-World Example: Mixed Caching Strategy

```typescript
// ❌ Next.js 15 (Everything cached by default)
'use server'
export async function updateDashboard(data) {
  await db.update(data)
  revalidatePath('/dashboard')  // Had to invalidate everything
}

// ✅ Next.js 16 (Dynamic by default)
'use server'
import { refresh, updateTag } from 'next/cache'

export async function updateDashboard(userId: string, data: FormData) {
  await db.update(data)

  // Most dashboard data is uncached (dynamic)
  refresh()  // Updates live metrics, notifications, activity feed

  // Only explicitly cached parts need tag invalidation
  updateTag(`user-profile-${userId}`)  // Cached profile section
}
```

### Quick Reference: Which Invalidation Method?

**Rule of Thumb:** Use `refresh()` most of the time in Next.js 16 (dynamic-by-default). Only use tag-based methods when you have explicit caching with `"use cache"`.

| After Mutation | Use | Behavior | Example |
|----------------|-----|----------|---------|
| Add to basket | `refresh()` | Updates uncached basket data, syncs UI | User sees count update |
| Vote cast | `refresh()` | Updates dynamic rankings, live data | Real-time leaderboard |
| Category added (cached) | `updateTag('categories')` | Expires cached categories immediately | Admin sees new category |
| Profile updated | `refresh()` | User-specific data is dynamic by default | Dashboard shows changes |
| Product updated (cached) | `updateTag('product-123')` | User sees their edit immediately | Read-your-own-writes |
| Blog published (cached) | `revalidateTag('blog', 'days')` | Background refresh, eventual consistency | Stale-while-revalidate |
| Feedback submitted | `refresh()` | Dynamic feedback list updates | Shows new submission |

**Decision Logic:**

| Is Data Cached? | Need Immediate Feedback? | Use This |
|-----------------|-------------------------|----------|
| No (dynamic) | — | `refresh()` |
| Yes (cached) | Yes (user's own changes) | `updateTag()` |
| Yes (cached) | No (eventual consistency OK) | `revalidateTag()` |

### TanStack Query Integration

With Next.js 16's dynamic-by-default + TanStack Query:

```typescript
'use server'
export async function updateBasketItem(itemId: string, quantity: number) {
  await db.basketItems.update(itemId, { quantity })

  // Server-side: refresh uncached server components
  refresh()  // Updates any uncached server data

  // Client-side: TanStack Query handles its own cache
  // (No action needed - mutation hook invalidates automatically)
}
```

**The beauty**: Less coordination needed! Server uses `refresh()` for its uncached data, TanStack Query manages client cache independently.

## Related
[[Next.js Rendering Architecture - Server Components, Client Components, and State Management]]
