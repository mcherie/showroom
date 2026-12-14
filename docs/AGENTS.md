# docs/ — Documentation Conventions

How this folder is organized and what each subfolder is for. Read this before adding a doc here, so it lands in the right place and in the right form.

## `recipes/` — Optional extensions

Self-contained how-to guides for **optional** capabilities a fork *may* adopt (e.g. Supabase + Drizzle, Playwright E2E, monorepo conversion, GitHub rulesets). Any given fork may or may not apply a given recipe — they are not part of the base template.

**Self-contained rule:** each recipe must be implementable from that one document alone. A reader should be able to take a single recipe as a standalone text file and apply it to their fork without any other repo context. Inline whatever the recipe depends on — reference material goes in an appendix rather than pointing at repo-specific skills or files a fork might not have.

## `updates/` — Upstream template changes

Dated adoption guides for template-level changes that originate in the root **agentic-next-template** and flow *downstream* to forked projects (tooling, config, CI, dependencies, conventions). This is the upstream → fork sync channel: a fork reads new `updates/` entries to pull in improvements made to the template after it was forked. Authored via the `/create-update` skill (see the root `AGENTS.md`).

Updates dated before 2026-11-27 name `CLAUDE.md`, which was the instructions file until the Codex setup update renamed it. They stay as written, because a fork that has not made the rename still has that file. On a fork that has, read `CLAUDE.md` in those updates as `AGENTS.md`.

**Recipes vs. updates in one line:** a recipe is an *optional capability you might add*; an update is a *change to the template itself that forks should absorb*.

## Reference docs (top level of this folder)

Standing references the root `AGENTS.md` points to on demand — not auto-loaded into memory:

- `nextjs-16-changes.md` — Next.js 16 caching/async-API model
- `development.md` — commands, environment, CI, report tooling
- `conventions.md` — code conventions: styling, components, data fetching, forms, TypeScript, file layout, tooling
- `test-scoping-reference.md` — rationale behind the test-scoping rules
- `posthog-integration.md` — canonical PostHog/analytics conventions (shared with the Cursor rule)
- `release-plan-template.html` — client-facing release plan template
