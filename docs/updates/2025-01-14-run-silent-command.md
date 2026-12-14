# Update: Context-Efficient Silent Command Runner

**Date:** January 14, 2025
**Affects:** New files to add

## Summary

Add a `run-silent` utility that minimizes output for AI coding agents. Shows `✓` on success, full output only on failure—saves context tokens.

## The Problem

When AI agents run commands like `pnpm type-check` or `pnpm test`, successful output consumes context tokens unnecessarily. Failures need full output for debugging, but successes just need confirmation.

## The Solution

Add a shell script and npm script that wraps commands with minimal-output behavior.

### 1. Create `scripts/run-silent.sh`

```bash
#!/usr/bin/env bash
# run-silent: Context-efficient command runner for AI coding agents
# Shows minimal output on success, full output on failure
#
# Usage: ./scripts/run-silent.sh "description" "command"
# Example: ./scripts/run-silent.sh "Type check" "pnpm type-check"

set -euo pipefail

if [[ $# -lt 2 ]]; then
    echo "Usage: run-silent <description> <command>"
    echo "Example: run-silent 'Type check' 'pnpm type-check'"
    exit 1
fi

description="$1"
command="$2"
tmp_file=$(mktemp)

cleanup() { rm -f "$tmp_file"; }
trap cleanup EXIT

# Disable errexit for the command execution so we can capture failures
set +e
eval "$command" > "$tmp_file" 2>&1
exit_code=$?
set -e

if [[ $exit_code -eq 0 ]]; then
    printf "✓ %s\n" "$description"
else
    printf "✗ %s\n" "$description"
    cat "$tmp_file"
fi

exit $exit_code
```

### 2. Make it executable

```bash
chmod +x scripts/run-silent.sh
```

### 3. Add npm script to `package.json`

```json
{
  "scripts": {
    "silent": "./scripts/run-silent.sh"
  }
}
```

## Usage

```bash
# Instead of:
pnpm type-check  # Outputs many lines even on success

# Use:
pnpm silent "Type check" "pnpm type-check"
# Success: ✓ Type check
# Failure: ✗ Type check + full error output
```

### Common Commands

```bash
pnpm silent "Type check" "pnpm type-check"
pnpm silent "Lint" "pnpm lint"
pnpm silent "Tests" "pnpm test"
pnpm silent "Build" "pnpm build"
```

### Chaining Commands

```bash
pnpm silent "Type check" "pnpm type-check" && pnpm silent "Lint" "pnpm lint"
```

## CLAUDE.md Update

**Important:** Update the existing "Development Commands" section in `CLAUDE.md`:

1. Add a new "Context-Efficient Commands" section **ABOVE** the existing commands
2. **Remove** any standalone references to `pnpm type-check`, `pnpm lint`, `pnpm test`, `pnpm build` that duplicate the silent versions
3. Keep non-silent versions only for commands that need interactive output (like `pnpm dev`, `pnpm test:watch`)

### Before (typical existing section):

```markdown
## Development Commands

```bash
pnpm dev          # Start dev server
pnpm type-check   # Run TypeScript check
pnpm lint         # Run linter
pnpm test         # Run tests
pnpm build        # Production build
```
```

### After (replace with):

```markdown
## Context-Efficient Commands

Use `pnpm silent "label" "command"` for type-check, lint, test, and build. Shows `✓` on success, full output only on failure—saves context tokens.

```bash
# Context-efficient (use these!)
pnpm silent "Type check" "pnpm type-check"
pnpm silent "Lint" "pnpm lint"
pnpm silent "Tests" "pnpm test"
pnpm silent "Build" "pnpm build"
```

## Development Commands

```bash
pnpm dev          # Start dev server (needs live output)
pnpm test:watch   # Run tests in watch mode (interactive)
pnpm lint:fix     # Auto-fix lint issues
```
```

The silent commands should be the **primary/default** way to run checks, with the original commands only listed when interactive output is needed.
