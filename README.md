# Next.js Template for Agentic Development

A production-ready Next.js 16 template optimized for AI-assisted development. Start a new project with modern infrastructure already wired, extend it with recipes for common scenarios, and receive ongoing improvements through self-contained update documents.

## Start a New Project

```bash
gh repo clone rangle/agentic-next-template my-project
cd my-project
rm -rf .git && git init
pnpm install
```

Then ask Claude Code: *"Reset the template for a new project"* — it will follow [`docs/recipes/reset-template.md`](docs/recipes/reset-template.md) to remove the demo, clean up references, and leave you with a working foundation.

## What You Get

The template ships with infrastructure you'd otherwise spend days wiring:

- **Next.js 16** — App Router, Turbopack, React 19, React Compiler
- **TypeScript** — strict mode, `noUncheckedIndexedAccess`
- **Tailwind CSS v4** — OKLCH colors, CSS-first config, dark mode
- **Biome** — linting + formatting (replaces ESLint + Prettier)
- **Vitest** — React Testing Library, Beck-style test scoping rules
- **TanStack Query v5** — SSR support, sensible defaults
- **Server Actions** — `withActionHandler` pattern with consistent error handling
- **PostHog** — client + server analytics, structured logging via OpenTelemetry
- **Cookie consent** — c15t integration with GDPR/CCPA compliance
- **shadcn/ui** — New York style, pre-configured
- **GitHub Actions** — CI pipeline + Claude Code PR review and implementation workflows
- **Claude Code integration** — skills, rules, hooks, and context-efficient commands
- **Codex support** — one `AGENTS.md` holds the instructions for every agent, and `.codex/` and `.agents/skills` reuse Claude Code's hook and skills (see `docs/development.md`, Agent configuration). Claude Code 2.1.277 and later loads `AGENTS.md` natively. If a parent folder has a `CLAUDE.md` or you keep a `CLAUDE.local.md`, set **Project instructions** to `claude-md-and-agents-md` in `/config`

## Extend with Recipes

Recipes are step-by-step guides for transforming the template for common scenarios. Point Claude Code at the recipe and let it work.

| Recipe | What it does |
|--------|-------------|
| [reset-template.md](docs/recipes/reset-template.md) | Remove the demo and start fresh |
| [convert-to-monorepo.md](docs/recipes/convert-to-monorepo.md) | Restructure as a pnpm + Turborepo monorepo |
| [adopt-blueprint-project.md](docs/recipes/adopt-blueprint-project.md) | Wrap an existing POC as a blueprint alongside a fresh foundation app |
| [setup-supabase-branching.md](docs/recipes/setup-supabase-branching.md) | Add Supabase with schema-driven migrations, PR preview branching and an optional hook that blocks hand-written schema migrations |
| [setup-playwright-vercel-e2e.md](docs/recipes/setup-playwright-vercel-e2e.md) | Run Playwright E2E tests against Vercel preview deployments |
| [drizzle-supabase-connection.md](docs/recipes/drizzle-supabase-connection.md) | Fix Drizzle ORM + Supabase Vercel integration connection issues |
| [setup-github-rulesets.md](docs/recipes/setup-github-rulesets.md) | Configure GitHub branch protection rulesets via CLI |
| [setup-forgejo-branch-protection.md](docs/recipes/setup-forgejo-branch-protection.md) | Configure Forgejo branch protection (PR-only pushes, status checks, approvals) via API |
| [generate-release-plan.md](docs/recipes/generate-release-plan.md) | Generate self-contained HTML release plan reports |
| [ai-feedback-chatbot.md](docs/recipes/ai-feedback-chatbot.md) | Add an AI-powered feedback chatbot (via Request Starter) |
| [setup-posthog-experiments.md](docs/recipes/setup-posthog-experiments.md) | Zero-flicker PostHog A/B experiments on static pages with edge/client tracking agreement |
| [guard-docs-structure.md](docs/recipes/guard-docs-structure.md) | Block PRs that add unagreed docs directories, and review documentation quality on every prose change |
| [flatten-supabase-migrations.md](docs/recipes/flatten-supabase-migrations.md) | Collapse a huge Supabase migration history into a provably identical two-file baseline |

## Stay Current with Updates

The `docs/updates/` directory contains dated, self-contained documents that describe improvements discovered after the template was released. Each update is a standalone guide — it explains the problem, provides the exact code changes, and can be applied independently.

When you start a project from this template, periodically check for new updates and apply the ones relevant to your project. Updates cover things like dependency fixes, new patterns, tooling improvements, and security patches.

```bash
# See what's available
ls docs/updates/
```

Each file is named `YYYY-MM-DD-description.md` and includes everything needed to implement the change without referencing the template repo.

## Development

```bash
pnpm dev                 # Start dev server (Turbopack)

# Context-efficient commands (✓ on success, full output on failure)
pnpm silent:type-check
pnpm silent:lint
pnpm silent:test
pnpm silent:build

# Interactive
pnpm test:watch          # Tests in watch mode
pnpm lint:fix            # Auto-fix Biome issues
```

### Prerequisites

- Node.js 20+
- pnpm 10.12+

### Environment Variables

```bash
# PostHog Analytics (required)
NEXT_PUBLIC_POSTHOG_KEY=your_key
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com

# Redis — Hot Takes demo only (remove after reset)
REDIS_URL=redis://localhost:6379

# Cookie Consent — optional, omit for offline/cookie-only mode
# NEXT_PUBLIC_C15T_URL=https://your-c15t-instance.example.com

# OTel Logs — optional, auto-derived from PostHog host
# POSTHOG_OTLP_LOGS_URL=https://us.i.posthog.com/i/v1/logs
```

## Project Structure

```
├── src/
│   ├── app/
│   │   ├── actions/           # Server Actions by domain
│   │   │   └── shared/        # withActionHandler, utilities
│   │   ├── layout.tsx         # Root layout
│   │   ├── page.tsx           # Home page
│   │   ├── providers.tsx      # Client providers (Query, PostHog, c15t)
│   │   └── globals.css        # Tailwind v4 theme config
│   ├── components/
│   │   ├── ui/                # shadcn/ui components
│   │   └── consent-manager.tsx
│   ├── lib/
│   │   ├── logger.ts          # Structured logging (OTel → PostHog)
│   │   ├── posthog-client.ts  # Server-side PostHog
│   │   └── style-utils.ts     # cn() utility
│   └── instrumentation.ts     # OTel log provider (must sit beside app/, not at repo root)
├── instrumentation-client.ts  # Client-side PostHog init (root or src/, both resolve)
├── .claude/
│   ├── rules/                 # Enforced conventions (test scoping)
│   ├── skills/                # Browser testing, TDD, Postgres schema design
│   └── hooks/                 # Permission logging
├── docs/
│   ├── recipes/               # Transformation guides
│   └── updates/               # Incremental improvements
├── biome.jsonc
└── vitest.config.mts
```

## License

MIT
