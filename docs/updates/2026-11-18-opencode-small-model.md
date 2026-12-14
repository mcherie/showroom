# Update: Name OpenCode's Small Model

**Date:** November 18, 2026
**Affects:** `opencode.json`, `.github/workflows/opencode-review.yml` (new in the template), `.github/workflows/claude-code-review.yml` (trigger), any workflow step that runs `opencode run`, the `opencode-ai` version pin where the CLI is installed with npm
**Skip if:** your project does not run OpenCode (no `opencode-review.yml`, no docs guard, no other `opencode run` step).

## Why

OpenCode makes one extra model call per session to give the session a title. It makes that call on a "small model", and when the config names none it picks one from the provider's catalog. The `model:` input or `--model` flag has no say in the pick.

On OpenRouter the pick is a model nobody chose:

| OpenCode version | Small model it picks |
|---|---|
| 1.17.9 | `anthropic/claude-haiku-4.5` |
| 1.19.5, 1.19.6 | `google/gemini-nano-banana-2.1` (an image model) |

1.17 walks a fixed list that starts with Haiku 4.5, so a project pinned there keeps paying for a model a generation behind, and breaks the day OpenRouter retires it. 1.19 takes the newest model in a family instead, and on OpenRouter's catalog that lands on an image model. Upgrading the CLI changes the wrong model for another wrong model.

Both versions check `small_model` in the config before picking anything. Setting it puts every call of a run on models the repository names.

These results come from running each version headless against a local stand-in for OpenRouter and reading the `model` field of each request. With `small_model` set, all three versions sent the title call to the configured slug.

## The Change

### 1. `opencode.json`

Add `small_model`, using the same slug as your review workflow's `model:` input:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [".claude/rules/*.md"],
  "small_model": "openrouter/moonshotai/kimi-k2.6"
}
```

Keep the `openrouter/` prefix, as in the workflow. The title call is a few hundred tokens, so reusing the review model costs almost nothing and leaves one slug on the bill. Any cheap text model with tool support also works.

### 2. Steps that run `opencode run` directly

A step that calls the CLI itself (the docs guard recipe, a Forgejo review) can set the small model from the `MODEL` value it already has, so the two cannot drift and the step does not depend on an `opencode.json` being present:

```bash
export OPENCODE_CONFIG_CONTENT="{\"small_model\":\"${MODEL}\"}"

opencode run --model "${MODEL}" ...
```

`OPENCODE_CONFIG_CONTENT` is merged with the repository's `opencode.json`, so instructions and MCP servers defined there still apply.

### 3. The version pin

Where a workflow installs the CLI with npm, move the pin from `1.17.9` to `1.19.5`:

```yaml
      - name: Install OpenCode
        run: npm install -g opencode-ai@1.19.5
```

1.19.6 was published the day before this update. 1.19.5 is the newest release older than the seven-day cooldown this template applies to dependencies (see the pnpm release cooldown update).

The `anomalyco/opencode/github` action needs no pin change. Its install step always fetches the latest CLI, whatever ref the action itself is pinned to, which is one more reason to set `small_model` and not rely on a version's default.

## What the Template Ships

The template now runs the OpenCode review itself, so every template PR exercises this configuration:

- `.github/workflows/opencode-review.yml` is the workflow from `2026-05-27-opencode-openrouter-review.md`, on `openrouter/z-ai/glm-5.3-flash`. It reviews each opened PR and answers `@review`.
- `opencode.json` loads `.claude/rules/*.md` and sets `small_model` to the same slug.
- `claude-code-review.yml` no longer runs on PR open. Comment `@claude-review` on a PR for a second review from Claude.

A fork created after this update needs an `OPENROUTER_API_KEY` repository secret, or the OpenCode review fails on its first PR. A fork that wants Claude as its only reviewer can delete `opencode-review.yml` and `opencode.json` and restore the `pull_request` trigger in `claude-code-review.yml`. An existing fork is not required to switch reviewers. The steps below apply only where OpenCode already runs.

## Adopting Into an Existing Project

1. Find every place OpenCode runs:

   ```bash
   grep -rn -E "opencode run|opencode-ai@|anomalyco/opencode" .github .forgejo 2>/dev/null
   ```

2. If the repository has an `opencode.json`, add `small_model` as in section 1. If it has none and you use the GitHub action, create the file from the snippet.
3. For each step that runs `opencode run`, add the `OPENCODE_CONFIG_CONTENT` export from section 2 on the line before the command.
4. Change each `opencode-ai@1.17.9` (or older) pin to `opencode-ai@1.19.5`. If several workflows install the CLI, change them in one commit so they stay on one version.
5. If you later change the review model, change `small_model` in the same commit.

## Verification

Trigger each workflow once (open a PR, or comment `@review`), then open https://openrouter.ai/activity and filter to the time of the run. Every request should name a slug that appears in your repository. A row for `anthropic/claude-haiku-4.5` or `google/gemini-nano-banana-2.1` means a step is still running without `small_model`.

To check without spending anything, list what the repository names and compare:

```bash
grep -rn -E "small_model|MODEL:|model:" opencode.json .github/workflows
```

## Gotchas

- **The small model is per session, not per workflow.** Two workflows that each run OpenCode make two title calls. Fixing `opencode.json` covers both only if both run from the repository root. The export in section 2 covers a step wherever it runs.
- **A CLI upgrade can move the default again.** The pick changed between 1.17 and 1.19 with no release note about cost. A named `small_model` is what holds across upgrades.
- **Claude workflows are not affected.** `claude-code-review.yml` and `claude-implement.yml` run the Claude Code action, which does not read `opencode.json`.

## CLAUDE.md Update

No changes needed. This is CI configuration and does not affect how the codebase is developed.
