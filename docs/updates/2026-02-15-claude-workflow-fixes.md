# Update: Claude Code Action Workflow Fixes

**Date:** February 15, 2026
**Affects:** `.github/workflows/claude.yml`, `.github/workflows/claude-implement.yml`
**Skip if:** Your project doesn't use the Claude Code GitHub Action workflows.

## Summary

Three fixes to the Claude Code Action workflows that prevent the action from authenticating and taking action on PRs/issues. Discovered in Iron Spector.

## Workflow Fixes

### 1. `claude.yml` permissions: read -> write

The template ships `claude.yml` with read-only permissions, but `@claude` mentions expect Claude to take action (create branches, push commits, open PRs, comment on issues).

**In `.github/workflows/claude.yml`**, update the permissions block:

```yaml
# Before
permissions:
  contents: read
  pull-requests: read
  issues: read
  id-token: write
  actions: read

# After
permissions:
  contents: write
  pull-requests: write
  issues: write
  id-token: write
  actions: read
```

`claude-implement.yml` already has write permissions — no change needed there.

### 2. Add `github_token` input

Neither workflow passes `github_token` to the action, so authentication falls back to OIDC token exchange with Anthropic's endpoint. Passing `github_token` directly is more robust and removes an unnecessary network dependency.

**In both `.github/workflows/claude.yml` and `.github/workflows/claude-implement.yml`**, add `github_token` to the `with:` block:

```yaml
with:
  claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
  github_token: ${{ secrets.GITHUB_TOKEN }}
```

### 3. Add `GH_TOKEN` env var

The `gh` CLI (used in `--allowed-tools` for `gh pr create`, `gh issue comment`, etc.) needs `GH_TOKEN` in the environment to authenticate. Without it, `gh` commands fail silently and Claude falls back to manual workarounds.

**In both `.github/workflows/claude.yml` and `.github/workflows/claude-implement.yml`**, add `GH_TOKEN` to the `env:` block:

```yaml
env:
  CONTEXT7_API_KEY: ${{ secrets.CONTEXT7_API_KEY }}
  GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```
