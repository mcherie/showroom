# Update: Pin Model and Cap Turns in Claude Code Review

**Date:** May 21, 2026 (model changed to the `sonnet` alias August 25, 2026)
**Affects:** `.github/workflows/claude-code-review.yml`
**Skip if:** Your project doesn't use the Claude Code Review GitHub Action.

## Summary

`claude-code-action@v1` removed the top-level `model:` input. Passing it does nothing. Without `--model` inside `claude_args`, the action silently runs Opus 4.7 with 1M context, which at the time cost roughly 5 to 8 times Sonnet 4.6 for the same review.

This update sets the model to Sonnet and caps conversation turns. Discovered after the May 2026 cost spike on `rangle/airbender`.

## What Changed

1. **Model pin.** `--model sonnet` inside `claude_args`. This update first pinned the explicit ID `claude-sonnet-4-6` so that upgrades would be visible commits. The pin went a generation stale within three months, so the template moved to the alias. The auto-implement PR creation update (August 25, 2026) has the reasoning and what the alias costs you.
2. **Turn cap.** `--max-turns 100` ceiling against runaway sessions. The action has no implicit cap; if you don't set this, only `timeout-minutes` will stop a long run.
3. **Inline comment tools.** `--allowedTools` expanded so reviews can be posted inline via `mcp__github_inline_comment__create_inline_comment` and the `gh pr` family.
4. **Sticky progress.** `track_progress: true` keeps one sticky status comment on the PR instead of a fresh comment per run.
5. **Multi-line `claude_args`.** Easier to diff and read; the previous single-line string was hiding flags.

## Complete Workflow File

```yaml
name: Claude Code Review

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
  claude-review:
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

      - name: Run Claude Code Review
        id: claude-review
        uses: anthropics/claude-code-action@v1
        env:
          CONTEXT7_API_KEY: ${{ secrets.CONTEXT7_API_KEY }}
        with:
          claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          track_progress: true
          plugin_marketplaces: 'https://github.com/anthropics/claude-code.git'
          plugins: 'code-review@claude-code-plugins'
          prompt: '/code-review:code-review --comment ${{ github.repository }}/pull/${{ github.event.pull_request.number || github.event.issue.number }}'
          allowed_bots: "claude[bot],github-actions[bot]"
          claude_args: |
            --mcp-config .github/mcp-config.json
            --model sonnet
            --max-turns 100
            --allowedTools mcp__github_inline_comment__create_inline_comment,Bash(gh pr comment:*),Bash(gh pr diff:*),Bash(gh pr view:*)
```

## Verification

After the next PR runs the workflow, confirm the model that actually ran:

```bash
gh run list --workflow=claude-code-review.yml --limit 1
gh run view <run-id> --log | grep '"model"'
```

You should see a Sonnet ID such as `"model":"claude-sonnet-5-5"`. If you see an Opus ID, often with a `[1m]` suffix, the pin isn't working. The usual cause is `--model` placed at the top level instead of inside `claude_args`.

Also confirm one `claude[bot]` sticky comment posted on the PR. If the job ran successfully but no comment appeared, you're missing `track_progress: true` or `pull-requests: write`.

## Pick Your Model

- `haiku`: cheapest, good for small or mechanical reviews
- `sonnet`: recommended default, balances quality and cost
- `opus`: most expensive, reserve for occasional deep audits

Change the `--model` line in `claude_args`. Each alias follows the newest model of that tier. A project that needs cost predictability more than currency can use an explicit ID, and should pin the current generation (`claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`).

## If Your IDE Warns "Invalid action input"

Trust it. The IDE validates against the action's `action.yml` at your pinned tag. If it flags a top-level `model:` as invalid, that's because v1 doesn't accept it. Don't rationalize the warning away because an older README example shows otherwise.
