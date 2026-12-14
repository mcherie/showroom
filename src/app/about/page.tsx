import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AboutPage() {
  return (
    <div className="container mx-auto max-w-2xl py-8">
      <div className="mb-8">
        <h1 className="mb-2 font-bold text-3xl">
          Next.js Template for Agentic Development
        </h1>
        <p className="text-muted-foreground">
          A production-ready Next.js 16 template designed for AI-assisted
          development workflows. Leverage Claude Code and other coding agents to
          build faster with comprehensive tooling built-in.
        </p>
      </div>

      <div className="mb-8">
        <Button asChild>
          <Link href="/">← Back to Hot Takes</Link>
        </Button>
      </div>

      <div className="space-y-6">
        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 font-semibold text-lg">Features Included</h2>
          <ul className="space-y-2 text-sm">
            <li>✓ Next.js 16 with App Router and React Compiler</li>
            <li>✓ TypeScript with strict mode</li>
            <li>✓ Tailwind CSS v4 with dark mode support</li>
            <li>✓ Biome for linting and formatting</li>
            <li>✓ Vitest with React Testing Library</li>
            <li>✓ TanStack React Query with Server Actions</li>
            <li>✓ PostHog Analytics integration</li>
            <li>✓ GitHub Actions CI/CD pipeline</li>
          </ul>
        </div>

        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 font-semibold text-lg">
            TanStack Query Patterns Demo
          </h2>
          <p className="mb-4 text-muted-foreground text-sm">
            The Hot Takes Board demonstrates key TanStack Query patterns:
          </p>
          <ul className="space-y-2 text-sm">
            <li>
              <strong>useQuery</strong> - Data fetching with automatic caching
            </li>
            <li>
              <strong>useMutation</strong> - Create and vote operations
            </li>
            <li>
              <strong>Optimistic Updates</strong> - Instant vote feedback
            </li>
            <li>
              <strong>Cache Invalidation</strong> - Auto-refresh after mutations
            </li>
            <li>
              <strong>Loading States</strong> - Skeleton UI while fetching
            </li>
            <li>
              <strong>Error Handling</strong> - Toast notifications on failure
            </li>
          </ul>
          <p className="mt-4 text-muted-foreground text-xs">
            Open TanStack Query DevTools (bottom-left in dev mode) to observe
            cache behavior in real-time.
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-6">
          <h2 className="mb-4 font-semibold text-lg">
            Architecture Highlights
          </h2>
          <ul className="space-y-2 text-sm">
            <li>
              <strong>Server Actions</strong> - Type-safe mutations with{" "}
              <code className="rounded bg-muted px-1">withActionHandler</code>
            </li>
            <li>
              <strong>Redis</strong> - Persistent storage for takes and votes
            </li>
            <li>
              <strong>Session-based voting</strong> - One vote per session per
              take
            </li>
            <li>
              <strong>shadcn/ui</strong> - Accessible, customizable components
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
