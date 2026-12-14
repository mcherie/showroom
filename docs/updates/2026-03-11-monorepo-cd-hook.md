# Update: Claude Code Hook to Enforce Root Commands in Monorepos

**Date:** March 11, 2026
**Affects:** `.claude/hooks/`, `.claude/settings.json`, monorepo workflow

## Summary

Added a `PreToolUse` hook pattern to the monorepo recipe that blocks `cd` commands and redirects Claude to use `pnpm --filter` from the workspace root instead.

## Why

Claude Code defaults to `cd`-ing into subdirectories before running commands. In a pnpm monorepo this breaks the filter workflow, loses root context, and can cause lockfile or dependency resolution issues. A hook intercepts the `cd` at the tool level and provides corrective feedback before the command ever runs.

## What Changed

### `docs/recipes/convert-to-monorepo.md`

Added a new section — "Claude Code: Enforce Root Commands with a Hook" — covering:

1. A bash hook script (`.claude/hooks/enforce-root-commands.sh`) that reads the Bash tool's JSON input, detects `cd` at the start of the command, and exits with code 2 plus a stderr message showing the `--filter` equivalent
2. The `.claude/settings.json` configuration to register it as a `PreToolUse` hook on the `Bash` matcher
3. An explanation of the mechanism (exit code 2 = feedback, not failure)

### Key Patterns section

Added a bullet for hook-enforced root context alongside the existing monorepo patterns.

## Reference

First implemented in Iron Spector (`ironspector/.claude/hooks/enforce-root-commands.sh`) with project-specific `@ironspector/*` examples. The recipe version uses generic `@your-project/*` placeholders.
