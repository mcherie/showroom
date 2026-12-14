# Template Update Adoption Rubric

Codified list of every update published in `agentic-next-template/docs/updates/`.
Used to audit how far each spawned project has adopted the template's evolution.

For each update an evaluator should classify the target project as:

- **Adopted** — the change is present and matches the intent.
- **Partial** — some of the change is present, or an older/divergent variant exists.
- **Not adopted** — the change is absent and would apply.
- **N/A** — the update is explicitly optional / opt-in / "skip if", or does not apply to this project's shape (e.g. monorepo-only hook in a single-app repo, or a feature the project legitimately doesn't use).

"Core" updates are expected everywhere. "Optional" updates are opt-in by design; not adopting them is not a gap.

---

## U01 — Context-efficient `run-silent` command  (2025-01-14) · Core
- `scripts/run-silent.sh` exists and is executable.
- `package.json` has a `"silent"` script pointing at it.
- `AGENTS.md` (or `CLAUDE.md`, before U33) documents "Context-Efficient Commands".

## U02 — Server action error environment tracking  (2025-01-14) · Core
- The `server_action_error` PostHog capture (in the `withActionHandler` util, typically `actions/shared/utils.ts`) includes `environment: process.env.NODE_ENV` and `vercelEnv: process.env.VERCEL_ENV ?? null`.

## U03 — Claude Code Action workflow fixes  (2026-02-15) · Core (if using claude.yml)
- `.github/workflows/claude.yml` permissions are `write` for contents/pull-requests/issues (not read).
- Both `claude.yml` and `claude-implement.yml` pass `github_token: ${{ secrets.GITHUB_TOKEN }}` and set `GH_TOKEN` in `env:`.
- N/A if the project doesn't use these workflows.

## U04 — Biome lint rule: React Compiler memoization guard  (2026-02-15) · Core
- `biome.jsonc` has `noRestrictedImports` (error) blocking `useCallback`/`useMemo`/`memo` from `react`.

## U05 — Claude review: trigger on open & @review only  (2026-03-06) · Core (if using review action)
- `.github/workflows/claude-code-review.yml` triggers only on PR `opened` + `issue_comment` containing `@review`.
- Has a `concurrency` group with `cancel-in-progress`, write perms, and a bot allowlist.
- (Superseded in detail by U18 — a project on U18 satisfies U05.)

## U06 — Beck-style test scoping rules & TDD references  (2026-03-09) · Core
- `.claude/rules/test-scoping.md` exists, with `paths` (not `globs`) frontmatter so it loads only for test files.
- `docs/test-scoping-reference.md` exists.
- The rules file loads through its `paths` frontmatter, so `AGENTS.md` (or `CLAUDE.md`, before U33) does not need a pointer or a "Test Scoping" heading for it.

## U07 — Vitest ESM fix (config rename + jsdom downgrade)  (2026-03-09) · Core
- Vitest config is named `vitest.config.mts` (not `.ts`).
- `jsdom` is pinned to `^26` (not v27) in devDependencies.

## U08 — Monorepo `cd` enforcement hook  (2026-03-11) · Optional / monorepo-only
- `.claude/hooks/enforce-root-commands.sh` exists.
- Registered as a `PreToolUse` hook on `Bash` in `.claude/settings.json`.
- N/A for single-app (non-monorepo) projects.

## U09 — PostHog structured logging via OpenTelemetry  (2026-03-17) · Core
- An instrumentation hook file and `src/lib/logger.ts` exist.
- OTel deps present: `@opentelemetry/api-logs`, `exporter-logs-otlp-http`, `resources`, `sdk-logs`.
- (See U16 for the corrected implementation shape, and U25 for the hook's required location. This entry originally specified the root as the hook's home; U25 supersedes that.)

## U10 — `after()` for serverless lifecycle  (2026-03-19) · Core pattern
- `after` imported from `next/server` and used to flush logs / drain queues / shut down PostHog after the response in server actions or route handlers.
- Pattern-based: presence of `after(` with `flushLogs`/queue/analytics work is the signal.

## U11 — nuqs for type-safe URL state  (2026-03-19) · Optional
- `nuqs` dependency + `NuqsAdapter` in providers.
- Only relevant for pages with filters/search/pagination. N/A if the project has no such surface.

## U12 — Permission request logging hook  (2026-03-20) · Optional (personal workflow)
- `.claude/hooks/log-permission-request.sh` exists.
- Registered as a `PermissionRequest` hook (usually in `settings.local.json`).
- `.claude/permission-requests.log` is gitignored.
- (Removed upstream by U23's hygiene section; N/A is the expected score on
  forks that follow U23.)

## U13 — Browser test skill  (2026-03-25) · Optional
- `.claude/skills/browser-test/` with `SKILL.md`, `references/commands.md`, `scripts/axe-audit.sh`.
- (U31 supersedes this entry's file list: `references/commands.md` and `scripts/axe-audit.sh` are removed, and `SKILL.md` points at the CLI's own guide. A project on U31 scores Adopted here with `SKILL.md` alone.)

## U14 — c15t cookie consent + PostHog cookieless mode  (2026-03-25) · Optional
- `@c15t/nextjs` dependency.
- `cookieless_mode` set in PostHog init (`instrumentation-client.ts`).
- `src/components/consent-manager.tsx` + ConsentManager wrapping the app.

## U15 — Named silent scripts & tsgo type checking  (2026-03-25) · Core
- Named scripts `silent:type-check`, `silent:lint`, `silent:test`, `silent:build` in package.json.
- `@typescript/native-preview` dev dependency; `type-check` runs `tsgo`; `type-check:tsc` retained for CI.
- (The tsgo half is superseded by U34. A project on U34 satisfies this bullet.)

## U16 — OTel logger dual-version no-op fix  (2026-03-28) · Core (depends on U09)
- The instrumentation hook creates `const loggerProvider = new LoggerProvider(...)` at module scope (not inside async register, not `| null`).
- `src/lib/logger.ts` resolves the provider by importing the hook module directly rather than calling `logs.getLogger()` off the global API. The specifier is `../instrumentation` on a project that has adopted U25, `../../instrumentation` before it.
- N/A if U09 not adopted.

## U17 — Report Claude review cost to PostHog  (2026-05-21) · Optional
- `.github/scripts/report-claude-cost.ts` exists.
- `claude-code-review.yml` has a "Report Claude cost" step + `show_full_output: "true"`.

## U18 — Pin model & cap turns in Claude review  (2026-05-21) · Core (if using review action)
- `claude-code-review.yml` `claude_args` contains an explicit `--model` and `--max-turns`.
- `track_progress: true` set.
- (U26 supersedes this entry's model half: the template now uses the `sonnet` alias rather than the pinned `claude-sonnet-4-6` this entry originally required. An explicit current-generation ID still scores Adopted. The turn cap is unchanged.)
- N/A if the project uses opencode-review instead (U20) or no review action.

## U19 — pnpm release cooldown (supply-chain guard)  (2026-05-25) · Core
- `pnpm-workspace.yaml` has `minimumReleaseAge: 10080`.
- `packageManager` is `pnpm@11.x` in package.json.
- CI `node-version` is 22.
- Partial if on pnpm 10.x with `minimumReleaseAge` but not the full pnpm 11 migration.

## U20 — Model-agnostic PR review via OpenCode + OpenRouter  (2026-05-27) · Optional
- `.github/workflows/opencode-review.yml` exists.
- `opencode.json` at root pointing instructions at `.claude/rules/*.md`.
- Optional within U20 (absence is not Partial): context7 doc lookups, i.e. an `mcp.context7` block in `opencode.json`, `CONTEXT7_API_KEY` in the review step's env, and a prompt line directing the reviewer to verify framework-API claims against current docs.

## U21 — Test-Driven Development skill  (2026-05-27) · Optional
- `.claude/skills/test-driven-development/SKILL.md` exists.
- (U23 and U32 narrow the skill's `allowed-tools`. Score the grant under those entries, not here.)

## U22 — Conductor worktree setup  (2026-05-29) · Optional
- `conductor.json` at root + `scripts/conductor-setup.sh` (executable).
- (Superseded by U30, which removes Conductor. A project on U30 satisfies U22.)

## U23 — Claude Code harness audit hardening  (2026-05-29) · Optional
- A grab-bag by design ("adopt the sections that match your fork"); score
  Adopted when the sections that apply to the fork are in place.
- If U21 is adopted: the TDD skill's frontmatter scopes its Bash grant to the
  test runner (no bare `Bash`). Test-runner wildcards such as
  `Bash(pnpm test:*)` still score Adopted here; U32 removes them.
- `.gitignore` covers `.claude/settings.local.json`; personal grants live
  there, not in the committed settings.
- `.claude/settings.json` MCP grants reference only servers that exist in
  `.mcp.json`.
- The permission-request logging hook is removed (supersedes U12), and
  `AGENTS.md` (or `CLAUDE.md`, before U33) avoids `@`-importing large reference docs, pointing to them on
  demand instead.

## U24 — PostHog source-map upload for Error Tracking  (2026-07-25) · Core
- `next.config.ts` imports `withPostHogConfig` from `@posthog/nextjs-config`, and its default export is an async `(phase, { defaultConfig })` function that applies the wrap only when BOTH `POSTHOG_API_KEY` and `POSTHOG_PROJECT_ID` are set, with `sourcemaps: { deleteAfterUpload: true }`.
- A credential preflight gates the wrap: `src/lib/posthog-source-maps.ts` exports `checkSourceMapUploadAccess`, which requests `/api/projects/:id/error_tracking/symbol_sets/`. Probing `/api/projects/:id/` instead is a defect: it needs the `project:read` scope the upload key does not carry.
- A failed preflight logs `[posthog] Source-map upload skipped: ...` and returns the unwrapped config. The build must not fail or throw on a dead key.
- `src/lib/__tests__/posthog-source-maps.test.ts` (or a co-located equivalent) covers the 401/403/404 and unreachable-host cases.
- `package.json` devDependencies include `@posthog/nextjs-config`.
- `pnpm-workspace.yaml` `allowBuilds` includes `"@posthog/cli": true`.
- `.env.example` documents `POSTHOG_API_KEY` (personal `phx_` key, Error tracking: Write), `POSTHOG_PROJECT_ID`, and `POSTHOG_HOST` (non-US regions only) as build-time-only, commented out.
- N/A if the project removed PostHog or disabled `capture_exceptions`.

## U25 — Instrumentation hook lives in `src/`  (2026-08-04) · Core (depends on U09)
- The hook is at `src/instrumentation.ts`, not at the repo root, on any project whose app router is at `src/app`.
- No `instrumentation.ts` remains at the repo root.
- `src/lib/logger.ts` imports the hook as `../instrumentation` (no `../../instrumentation` specifiers remain anywhere under `src/`).
- Auditable at build time: `grep -c '"\.next/server/instrumentation\.js"' .next/required-server-files.json` returns `1`. (A bare `grep -c instrumentation` also matches Next's unrelated `instrumentationClientInject` and `instrumentationClientRouterTransitionEvents` keys, which are present with or without the hook, so it cannot distinguish adoption.)
- `instrumentation-client.ts` is out of scope and correct at either level; do not flag its location.
- N/A if U09 not adopted, or if the project has no `src/` directory (app router at the repo root, where the root file is the correct location).

## U26 — Auto-implement opens its own PR  (2026-08-25) · Core (if using implement action)
- `claude-implement.yml`'s prompt names `gh pr create` with `--body-file` as an explicit final step, and forbids `$(...)` command substitution in the body. A prompt that ends at "push the branch and create a pull request" is Partial: that phrasing is what failed.
- The prompt states that a "Create PR" link does not count as opening a pull request, and requires the run to report a failed `gh pr create` rather than stopping at the pushed branch.
- `track_progress: true` is set, and `Bash(gh issue comment:*)` is **not** granted. In tag mode that grant is unusable, and an instruction to use it is what made the original failure silent. A project deliberately running implement in agent mode (no `track_progress`) scores Adopted with the grant present, provided its prompt routes the failure report through that comment.
- `--max-turns` and `timeout-minutes` are both set on the implement job.
- `show_full_output: "true"` is set. Optional within U26 on public repositories, where full SDK output in the run log is a real tradeoff.
- `--allowed-tools` includes `Bash(gh pr view:*)`.
- Model alias: `--model sonnet` in both review and implement. An explicit current-generation Sonnet ID also scores Adopted; a stale pinned ID (`claude-sonnet-4-6` or older) is Partial. `--model opus` in implement is Partial unless the manifest declares it as a deviation.
- Evidence check, not just config: for the most recent implement run, `gh pr list --state all --head <pushed-branch>` should show a PR authored by the bot. A human author means the workflow still isn't finishing.
- MCP tool grants in `--allowed-tools` must match server names in `.github/mcp-config.json` (e.g. `mcp__context7__*` for a server named `context7`; `mcp__context7-mcp__*` matches nothing).
- N/A if the project has no implement workflow.

## U27 — Name OpenCode's small model  (2026-11-18) · Core (if using OpenCode)
- `opencode.json` sets `small_model` to an `openrouter/<slug>` the project chose. Adopted also when every step that runs `opencode run` exports `OPENCODE_CONFIG_CONTENT` with a `small_model` before the command.
- A step that runs `opencode run` from outside the repository root, or in a repository with no `opencode.json`, has the `OPENCODE_CONFIG_CONTENT` export. Partial if `opencode.json` is set but such a step is not covered.
- Any `npm install -g opencode-ai@<version>` pin is `1.19.5` or newer, and every workflow that installs the CLI pins the same version. An older pin is Partial.
- N/A if the project does not run OpenCode (no `opencode-review.yml`, no `opencode run` step).

## U28 — OpenCode review for Roundhouse PRs  (2026-11-17) · Core (if using opencode-review with Roundhouse)
- The `opencode-review` job's `if` admits `rangle-roundhouse[bot]` on `pull_request` and excludes other `Bot` authors. A condition that admits all bots, or excludes all of them, is Partial: Roundhouse PRs then fail the action's permission check or go unreviewed.
- The `anomalyco/opencode/github` step is skipped for bot-authored PRs, and a separate step runs `opencode run --format json` and posts the result with `gh pr comment`.
- Both paths use one prompt (a YAML anchor on the action's `prompt` input, aliased in the direct step's env) and one model slug.
- `OPENROUTER_API_KEY` is reachable by the direct step (job-level `env`, or the step's own).
- The prompt tells the model to fetch the changeset with `gh pr diff`, since the direct path supplies no PR context.
- `opencode.json` has a `permission` block with `bash: allow` and `edit: deny`.
- Evidence check, not just config: the most recent Roundhouse PR opened after adoption has a `github-actions[bot]` review comment, and its `opencode-review.yml` run is `success` rather than `skipped` or `failure`.
- N/A if U20 is not adopted, or Roundhouse does not open PRs on the repo.

## U29 — Before-and-after screenshots on PRs  (2026-11-19) · Core
- A contribution doc (`docs/development.md` in the template) has a "Screenshots on Pull Requests" section covering: before at the merge base and after at the branch head, both production builds; 1280 and 390 widths at device scale factor 2; a privacy check of every image before upload; a `## Screenshots` section referencing images by local path; and one `gh pr edit` (or `gh pr create`) with `--body-file` and `--attach`. A Forgejo-hosted project scores Adopted with the "On Forgejo" variant instead: uploads through `POST /repos/{owner}/{repo}/issues/{index}/assets` and `tea pr edit --description-file`.
- The section's build commands are the project's own production build and start commands, not `next dev`.
- `AGENTS.md` (or `CLAUDE.md`, before U33) has one always-loaded line stating the convention and pointing at that section.
- Evidence check, not just config: the most recent merged PR that changed a page has a `## Screenshots` section with `github.com/user-attachments` images (Forgejo: `/attachments/` images on the instance), or a line saying why screenshots could not be taken. The branch commits no image files for the PR description.
- N/A if the project has no UI.

## U30 — Worktree setup without Conductor  (2026-11-19) · Core
- `scripts/worktree-add.sh` and `scripts/worktree-setup.sh` exist and are executable. `worktree-setup.sh` finds the main checkout with `git worktree list --porcelain` and does not read `CONDUCTOR_ROOT_PATH`.
- `worktree-setup.sh` links the project's own untracked env files (a monorepo lists them by path) and runs `pnpm install --frozen-lockfile`.
- `package.json` has `worktree:add` and `worktree:setup` scripts pointing at them.
- `.claude/hooks/require-worktree-script.sh` exists, is executable, exits 0 when `jq` is missing, and is registered as a `PreToolUse` hook with matcher `Bash` in `.claude/settings.json`.
- `.claude/hooks/require-worktree-script.test.sh` exists, and a CI workflow step runs it after checking for `jq` and failing if it is missing. The test without the CI step, or a CI step that lets the test skip, is Partial.
- `.claude/settings.json` allows `Bash(pnpm worktree:add:*)` and `Bash(pnpm worktree:setup)`.
- `conductor.json` and `scripts/conductor-setup.sh` are gone.
- `AGENTS.md` (or `CLAUDE.md`, before U33) has a routing line naming `pnpm worktree:add`.
- Behaviour check: piping `{"tool_input":{"command":"git worktree add ../x"}}` into the hook exits 2, and `pnpm worktree:add ../x` exits 0. `bash .claude/hooks/require-worktree-script.test.sh` prints `PASS`.

## U31 — Browser skills: agent-browser guide from the CLI, playwright-cli added  (2026-11-20) · Optional
- `.claude/skills/browser-test/` has `SKILL.md` and neither `references/commands.md` nor `scripts/axe-audit.sh` (files the project added itself may stay). `SKILL.md` tells the agent to load `agent-browser skills get core` (and `--ref commands`) instead of listing commands, and runs audits with `agent-browser a11y`. A `references/commands.md` or `scripts/axe-audit.sh` still present is Partial.
- `browser-test/SKILL.md` has no `allowed-tools` line. `.claude/settings.json` does not allow `Bash(npx:*)`, `Bash(npm:*)` or `Bash(npx agent-browser:*)`.
- `browser-test/SKILL.md` tells the agent to use its own `--session` and names the app's local URL.
- If the project has a Playwright suite: `.claude/skills/playwright-cli/` has `SKILL.md` and the upstream `references/` files. Its frontmatter has no `allowed-tools`, its description names when to use it versus `browser-test`, and an "In this repo" section gives the project's command form (`pnpm exec playwright cli`, or `pnpm --filter <pkg> exec` in a monorepo). N/A without a suite.
- `AGENTS.md` (or `CLAUDE.md`, before U33) has a routing line naming both skills. Optional within U31 (absence is not Partial).
- N/A if the project has neither the browser-test skill (U13) nor a Playwright suite.

## U32 — TDD skill grants exact test commands only  (2026-11-20) · Optional
- `.claude/skills/test-driven-development/SKILL.md` `allowed-tools` is `Read, Glob, Grep` plus the project's exact suite commands (template: `Bash(pnpm test)`, `Bash(pnpm silent:test)`; monorepo: the `pnpm --filter <app>` forms).
- No `*` in the grant, and no `Write` or `Edit`. A grant still holding `Bash(pnpm test:*)` or `Bash(pnpm test *)` is Partial.
- N/A if U21 is not adopted.

## U33 — One AGENTS.md and Codex setup  (2026-11-27) · Optional
- `AGENTS.md` at the repo root holds the project instructions, and no tracked `CLAUDE.md` remains at any level (`git ls-files | grep -c 'CLAUDE\.md$'` returns `0`). A root `AGENTS.md` that only points at a `CLAUDE.md` is Partial. Two files that each hold a copy of the instructions is Partial.
- No live reference to `CLAUDE.md` remains in workflows, rules, skills, recipes or reference docs. Dated files under `docs/updates/` keep theirs, and a line that tells the reader about `CLAUDE.local.md` or a parent folder's `CLAUDE.md` does not count.
- `AGENTS.md` names every file in `.claude/rules/` and when to read it. N/A for a project with no rules.
- The README or contribution doc tells Claude Code users to set **Project instructions** to `claude-md-and-agents-md` when a parent folder has a `CLAUDE.md` or they keep a `CLAUDE.local.md`.
- `.agents/skills` is a tracked symlink to `../.claude/skills` (`git ls-files .agents/skills` lists it, and `.gitignore` does not ignore it). A copied skills folder is Partial.
- `.codex/config.toml` has `hooks = true` under `[features]`, and an `[mcp_servers.<name>]` table for each server in `.mcp.json`.
- If U30 is adopted: `.codex/hooks.json` registers `.claude/hooks/require-worktree-script.sh` as a `PreToolUse` hook with matcher `^Bash$`, and `require-worktree-script.test.sh` has a Codex payload check. A second hook script written for Codex is Partial.
- The contribution doc (`docs/development.md` in the template) has an "Agent configuration" section that says which files serve which agent.
- N/A if nobody on the project runs Codex.

## U34 — TypeScript 7 replaces the tsgo preview  (2026-12-08) · Core
- `package.json` has `typescript` at `^7` or later in `devDependencies`, and no `@typescript/native-preview`.
- The `type-check` script is `tsc --noEmit`, and there is no `type-check:tsc` script.
- CI runs `pnpm run type-check` (or `pnpm type-check`). No workflow, hook or script still calls `type-check:tsc` or `tsgo`.
- A project still on `tsgo` plus `type-check:tsc` is Not adopted. One on TypeScript 7 that keeps a leftover `type-check:tsc` alias or the preview package is Partial.

---

### Scoring guidance
Count only Core + applicable updates for an "up to date" percentage. Report Optional
adoptions separately so a project isn't penalized for skipping opt-in tooling.
