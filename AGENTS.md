# AGENTS.md

This file holds the project instructions for Claude Code, Codex and other coding agents working in this repository.

## Project Overview

This is a production-ready Next.js 16 template optimized for AI-assisted development. It uses Next.js App Router, React 19, TypeScript, Tailwind CSS v4, and is designed to demonstrate best practices for modern web applications.

**Demo removed:** the template's Hot Takes demo and Redis were removed; Showroom does not use them.

**Starting a New Project:** When using this template for a new project, follow `docs/recipes/reset-template.md` and update this AGENTS.md file to contain only stack/architecture details relevant to your project (remove demo-specific references).

**Documenting Template Changes:** After a template-level change to tooling, config, CI, dependencies, or conventions, document it as a self-contained adoption guide via the `/create-update` skill (writes a dated file to `docs/updates/` AND a matching entry in `docs/updates/_adoption-rubric.md`; an update without a rubric entry is invisible to the Feedback Hub fleet).

## Where Things Live

Routing for cross-cutting concerns (most live outside this file so they don't load every turn):

- **Agent setup (Claude Code and Codex)** → `docs/development.md` (Agent configuration). Claude Code loads each file in `.claude/rules/` by path and Codex does not, so a new rule also needs a line in this file saying when to read it
- **Commands / CI / reports** → `docs/development.md` (prefer the `pnpm silent:*` scripts: `✓` on success, full output only on failure)
- **Worktrees** → create with `pnpm worktree:add <path> [git worktree add args]`, which also links env files and installs dependencies; a hook blocks raw `git worktree add`. Details in `docs/development.md` (Worktrees)
- **PR screenshots** → a PR that changes what a page shows carries before-and-after screenshots in its description; steps in `docs/development.md` (Screenshots on Pull Requests)
- **Browser checks / e2e** → `browser-test` skill (agent-browser) to check a change by hand in the running app; `playwright-cli` skill to write or debug Playwright specs once the project has a suite
- **Data layer** → Drizzle + Postgres: schema `src/db/schema.ts`, migrations `drizzle/` (`pnpm db:generate`, then `kilter db migrate`), client `src/db/index.ts`, PGlite test DB `src/db/test-db.ts`
- **Analytics** → `src/lib/posthog-client.ts` (server) and `src/app/providers.tsx` (client)
- **Env / secrets** → `.env.example`; Kilter injects `DATABASE_URL`; local secrets in `secrets.env` (git-ignored), deployed ones via `kilter secrets set`
- **Cookie consent** → `src/components/consent-manager.tsx`; background in `docs/updates/2026-03-25-c15t-cookie-consent.md`
- **Auth** → Authentik OIDC (step 9 of `docs/PLAN.md`); none yet
- **API route handlers** → none yet; convention is `src/app/api/<name>/route.ts` with async params (Next.js 16)
- **Next.js 16 caching** → `docs/nextjs-16-changes.md` (dynamic-by-default; read before adding `"use cache"`)
- **Code conventions** → `docs/conventions.md`: styling (Tailwind v4), shadcn/ui, TanStack Query, forms, TypeScript strictness, file layout, loading states, metadata, Biome and pnpm. Read it before adding UI, a form, a route or a dependency
- **Tests** → test behavior and collaborations, not internal mechanics; co-locate `foo.test.ts` with `foo.ts`. Full rules in `.claude/rules/test-scoping.md`: Claude Code loads it with test files, and other agents read it before editing a test file (`*.test.*`, `*.spec.*`, `__tests__/`); rationale in `docs/test-scoping-reference.md`

## Architecture Patterns

### Server Actions Architecture

All Server Actions follow a consistent pattern using `withActionHandler` — see the implementation in `src/app/actions/shared/utils.ts` and example usage in `src/app/actions/hot-takes.ts`.

**Key behaviors:**
- Returns `ActionResult<T>` type: `{ success: true; data: T }` or `{ success: false; error: string }`
- Automatically logs errors to PostHog with event `server_action_error`
- Pass `distinctId` as second parameter for user-specific error tracking
- Omit `distinctId` for anonymous errors (will use "anonymous" with `isAnonymous: true` flag)

**Organization:**
- Place Server Actions in `src/app/actions/` organized by domain (e.g., `contact.ts`, `user.ts`)
- Shared utilities go in `src/app/actions/shared/`

### PostHog Analytics Integration

Canonical conventions — integration points, API keys, feature flags, custom properties, and event/property naming — live in `docs/posthog-integration.md` (single source, shared with the Cursor rule).

## Important Notes

- **React Compiler** is enabled - avoid manual memoization unless necessary
- **Turbopack** is the dev server - much faster than Webpack
- **Next.js 16** uses async request APIs - must call `connection()` in layouts/metadata functions. See `docs/nextjs-16-changes.md` for full details (read on demand — not auto-loaded into memory).
- Tests exclude pattern: Biome skips `__tests__`, `*.test.*`, `*.spec.*` files

## Showroom

This repo is Showroom. Read `docs/PLAN.md` before any work: it holds the rules, decisions, build order and fallbacks.
