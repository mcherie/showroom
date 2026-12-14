# Update: Model-Agnostic PR Review via OpenCode + OpenRouter

**Date:** May 27, 2026
**Affects:** `.github/workflows/opencode-review.yml` + `opencode.json` (both new, optional)
**Skip if:** You're happy with the Claude Code Review action and only ever want Anthropic models doing reviews.

## Summary

This adds an automated PR review that runs through the [OpenCode](https://opencode.ai) GitHub action on **any model available through [OpenRouter](https://openrouter.ai)**, instead of being tied to Anthropic. It is the same review shape as `claude-code-review.yml` (trigger on PR open or `@review`, post comments on the PR), but the model is a swappable `model: openrouter/<slug>` slot.

Use it when you want one of:

- **Model choice.** Run reviews on Kimi K2.6, DeepSeek V4, GLM-5.3, Gemini, GPT, etc.
- **Cost control.** Route reviews to a cheaper or precision-tuned model and keep a fallback chain, instead of paying frontier prices on every PR.
- **Forge portability.** OpenCode also runs as a plain CLI, so the same review can later be ported to Forgejo + Woodpecker (where GitHub-Action wrappers don't apply). See the note at the bottom.

Validated on `hoffination/today` with Kimi K2.6.

## Setup

1. **Provision an OpenRouter API key** at https://openrouter.ai/keys (starts with `sk-or-...`).
2. **Add it as a repo secret** named `OPENROUTER_API_KEY` (Settings → Secrets and variables → Actions).
3. **Add the workflow file** below as `.github/workflows/opencode-review.yml`.
4. **Add an `opencode.json`** (see "Feed the reviewer your conventions" below) so the reviewer reads your `.claude/rules/*.md`, not just CLAUDE.md, and so OpenCode's background calls stay on a model you chose.
5. **(Optional)** wire the context7 MCP into the review so findings about framework APIs are checked against current docs instead of model memory. See "Optional enhancement: context7 doc lookups" below.

No GitHub App install is required: this uses the workflow's built-in `GITHUB_TOKEN` to post comments (they appear as `github-actions[bot]`). If you'd prefer a dedicated comment identity, run `opencode github install` to set up the OpenCode GitHub App instead.

## Complete Workflow File

```yaml
name: OpenCode Review

on:
  pull_request:
    types: [opened]
  issue_comment:
    types: [created]

# Cancel in-progress runs when a new commit is pushed to the same PR branch
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.head.ref || github.event.issue.number }}
  cancel-in-progress: true

jobs:
  opencode-review:
    if: |
      (github.event_name == 'pull_request') ||
      (github.event_name == 'issue_comment' && github.event.issue.pull_request && contains(github.event.comment.body, '@review'))
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      issues: write
      id-token: write

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 1

      - name: Run OpenCode Review
        uses: anomalyco/opencode/github@latest
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          use_github_token: true
          model: openrouter/moonshotai/kimi-k2.6
          prompt: |
            You are a senior engineer reviewing a pull request. Review ONLY the
            lines changed in this PR's diff.

            First read the root CLAUDE.md and any .claude/rules/*.md. Treat
            CLAUDE.md as author guidance: review for the conventions it states,
            don't invent rules.

            Priorities, in order:
            1. Correctness: logic errors, unguarded null/undefined
               (noUncheckedIndexedAccess means array access must be checked),
               race conditions, broken control flow, wrong Next 16 async API use
               (await params/cookies, connection()).
            2. Security: injection, auth/authorization gaps, data exposure,
               leaked secrets.
            3. Repo conventions CI does NOT catch: manual useMemo/useCallback/memo
               (React Compiler is on), Server Actions not wrapped in
               withActionHandler or not zod-validated, missing cache invalidation
               (refresh()/updateTag) after a mutating action, business logic
               duplicated instead of shared.
            4. Clear reuse / simplification wins.

            Do NOT flag:
            - Anything Biome, tsc, or vitest catches (formatting, import order,
              class sort, type errors, failing tests) -- CI runs these separately.
            - Pre-existing issues, or issues on lines this PR did not modify.
            - Nitpicks a senior engineer wouldn't raise; style not stated in
              CLAUDE.md.
            - Changes that are plausibly intentional and part of the PR's purpose.

            For each candidate issue, silently rate 0-100 your confidence it is a
            real, in-practice problem. Surface only issues you'd score 80+. If
            nothing clears the bar, post one comment saying no blocking issues
            were found.

            Output: concise inline comments on the exact changed lines, each with
            the problem and a concrete fix. Group by severity (Blocking,
            Recommended). No emojis, no praise.
```

## Feed the reviewer your conventions

OpenCode traverses up from the repo root and **auto-loads `CLAUDE.md`** as a fallback when no `AGENTS.md` exists, so the reviewer already sees your root conventions. It does **not** auto-load `.claude/rules/*.md` (that's a Claude Code glob mechanism). Add an `opencode.json` at the repo root so those rules come along:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [".claude/rules/*.md"],
  "small_model": "openrouter/moonshotai/kimi-k2.6"
}
```

This is often a bigger quality win than the prompt wording, because the reviewer starts enforcing the same rules your Claude reviews do (test-scoping, etc.).

**Keep `small_model` set.** OpenCode makes one extra call per session to title it, on a "small model" it picks itself when the config names none. On OpenRouter that pick is `anthropic/claude-haiku-4.5` up to OpenCode 1.17, and `google/gemini-nano-banana-2.1`, an image model, on 1.19. Neither is the model you chose in the workflow. Set `small_model` to the same slug as the workflow's `model:` input, or to any cheap text model, and change the two together.

**Tailor priority #3 to your repo.** The prompt's "repo conventions CI does NOT catch" list is the highest-signal part: it targets what Biome/tsc/vitest can't check. Edit it to match your own CLAUDE.md (e.g. data-access-layer placement, cache-invalidation patterns, auth gates) rather than leaving the template defaults.

## Optional enhancement: context7 doc lookups

The reviewer runs on a bare runner, so when a finding hinges on framework or library API behavior (Next 16 async request APIs, Drizzle, TanStack Query), it judges from whatever the model absorbed in training, with no way to check a current doc. Wiring the [context7](https://context7.com) remote MCP into the review grounds those findings in current documentation. Skip this if you want the review to stay a single-secret setup. Validated on `hoffination/feedback-hub` (the Forgejo/CLI variant of this review).

Three pieces, and all three are needed:

**1. Add the MCP server to `opencode.json`:**

```json
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [".claude/rules/*.md"],
  "small_model": "openrouter/moonshotai/kimi-k2.6",
  "mcp": {
    "context7": {
      "type": "remote",
      "url": "https://mcp.context7.com/mcp",
      "enabled": true,
      "headers": {
        "CONTEXT7_API_KEY": "{env:CONTEXT7_API_KEY}"
      }
    }
  }
}
```

The `CONTEXT7_API_KEY` header is the form opencode's own docs show for context7. `{env:CONTEXT7_API_KEY}` interpolates to an empty string when the variable is unset, so local `opencode` runs without the key still work; they just get the anonymous rate tier. The key only raises the rate limit (mint one at https://context7.com/dashboard).

**2. Export the key in the review step's `env`:**

```yaml
      - name: Run OpenCode Review
        uses: anomalyco/opencode/github@latest
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          # Raises the context7 MCP rate limit (opencode.json interpolates it);
          # unset falls back to the anonymous tier.
          CONTEXT7_API_KEY: ${{ secrets.CONTEXT7_API_KEY }}
```

Add the key as a repo secret named `CONTEXT7_API_KEY` (Settings → Secrets and variables → Actions).

**3. Point the prompt at the tools.** Without this the MCP sits idle: the model has no reason to call it. Append to the review prompt, after the "Do NOT flag" list:

```
When an issue hinges on framework or library API behavior (Next 16
async APIs, Drizzle, TanStack Query), verify against current docs
with the context7 MCP tools before scoring it -- do not rely on
memory of the API.
```

Tailor the parenthetical library list to your stack, same as priority #3.

**Trade-off:** doc lookups add MCP round-trip latency to a review that runs on every PR, and better-grounded findings may clear the 80+ confidence bar more often, making the bot chattier.

## Gotcha: `use_github_token` still needs `GITHUB_TOKEN` in `env`

Setting `use_github_token: true` is **not** enough on its own. The action does not auto-inject the workflow token; you must also pass it explicitly in the `env:` block:

```yaml
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

Without it the run fails immediately at the comment step with:

```
GITHUB_TOKEN environment variable is not set. When using use_github_token, you must provide GITHUB_TOKEN.
...
undefined is not an object (evaluating 'm.rest')
```

This bit us on the first `today` run. The `env:` line above is the fix.

## Gotcha: bot-authored PRs fail the action's permission check

The action requires the PR author to have `write` or `admin`, and GitHub reports `none` for every bot, so a PR opened by Roundhouse or Dependabot fails with `User <bot> does not have write permissions`. `2026-11-17-opencode-review-roundhouse-prs.md` skips other bots and reviews Roundhouse PRs through the CLI.

## Pick Your Model

Set the `model:` input to `openrouter/<slug>`. Confirm current slugs at https://openrouter.ai/models.

| Model | Slug | Notes |
|---|---|---|
| Kimi K2.6 | `openrouter/moonshotai/kimi-k2.6` | Precision-heavy; flags fewer but rarely wrong. Good default for a review bot. |
| DeepSeek V4 Pro | `openrouter/deepseek/deepseek-v4-pro` | Cheap, 1M context. Generation-strong; review-strength less proven. (`deepseek-v4-flash` is cheaper still.) |
| GLM-5.3 | `openrouter/z-ai/glm-5.3` | Open-weight, 1M context, so the widest margin on large diffs. (`glm-5.3-flash` is cheaper.) |
| Claude Sonnet 5.5 | `openrouter/anthropic/claude-sonnet-5.5` | Frontier baseline if you want OpenRouter routing but Anthropic quality. |

**Important caveat: code review is a different task than code generation.** Models that top SWE-bench (DeepSeek V4, Qwen3-Coder) don't necessarily lead at spotting bugs in someone else's diff. Review rewards precision (false positives train developers to ignore the bot) over raw build-it capability. Published review-specific benchmarks lag the current model versions, so validate on a handful of your own real PRs before committing to a pin.

## Verification

After the workflow runs on a PR:

```bash
gh run list --workflow=opencode-review.yml --limit 1
gh run view <run-id> --log
```

- The install step should print `Installing opencode version: ...`.
- The run should get past the token step (no `GITHUB_TOKEN environment variable is not set`).
- A `github-actions[bot]` comment (summary and/or inline) should appear on the PR.
- OpenRouter's activity page (https://openrouter.ai/activity) should list only the slugs you set in `model:` and `small_model` for the run.

If you see an OpenRouter auth error, the `OPENROUTER_API_KEY` secret is missing or wrong. If the run dies on the token step, re-check the `GITHUB_TOKEN` env line above.

## Relationship to `claude-code-review.yml`

This is an **alternative**, not a required replacement. Options:

- **Replace:** delete `claude-code-review.yml` and use only this (what `today` does).
- **Run alongside:** keep both, but give them distinct comment triggers (e.g. `@review` for Claude, `@oc-review` for OpenCode) so they don't double-fire on the same PR.

The shared `/code-review` rubric used by the Claude action does not port to OpenCode (it's a Claude Code plugin command). The `prompt:` above is a distilled version of it: the confidence gate (surface only 80+), the false-positive exclusion list, and the "skip what CI catches" framing all come from that rubric. If you run both actions, consider extracting the rubric into a `review-prompt.md` both reference so they stay in sync.

## Note: Forgejo + Woodpecker portability

The `anomalyco/opencode/github` action is GitHub-shaped (GitHub events + `api.github.com`). It does **not** run on Woodpecker and won't post to Forgejo PRs out of the box. For those forges, drop the wrapper and run the `opencode` CLI directly in a container step (`opencode run "<prompt>"` against the diff), then post the result via Forgejo's API or the `tea` CLI. The trigger and model run are easy; the comment-posting script is the one new piece.
