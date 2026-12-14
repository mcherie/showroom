# Update: Claude Code Review — Trigger on Open & @review Only

**Date:** March 6, 2026
**Affects:** `.github/workflows/claude-code-review.yml`
**Skip if:** Your project doesn't use the Claude Code Review GitHub Action.

## Summary

The code review workflow previously ran on every PR event (`opened`, `synchronize`, `ready_for_review`, `reopened`), triggering a full review on every push. This update limits it to run only on initial PR open and when someone comments `@review` — matching the pattern proven in Iron Spector.

## What Changed

1. **Triggers** limited to `opened` + `@review` comments (not every push)
2. **Conditional execution** ensures the review only runs on the right events
3. **Concurrency group** prevents duplicate runs on the same PR
4. **Write permissions** for PR comments
5. **Bot allowlist** prevents infinite loops with bot comments

## Complete Workflow File

Replace your `.github/workflows/claude-code-review.yml` with this:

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
          plugin_marketplaces: 'https://github.com/anthropics/claude-code.git'
          plugins: 'code-review@claude-code-plugins'
          prompt: '/code-review:code-review --comment ${{ github.repository }}/pull/${{ github.event.pull_request.number || github.event.issue.number }}'
          allowed_bots: "claude[bot],github-actions[bot]"
          claude_args: "--mcp-config .github/mcp-config.json"
```

**Note:** If your project uses additional environment variables or `with:` parameters (e.g., `github_token`, custom `allowed_tools`), add them to the appropriate section. The structure above is the minimal working version.
