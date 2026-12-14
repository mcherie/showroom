# Converting This Template to a Monorepo

Convert this Next.js template into a pnpm + Turborepo monorepo structure.

## Goal

Transform a single-app repo into:

```
your-project/
├── apps/
│   └── web/                    # This template (moved here)
├── libs/                       # Shared packages (future)
├── package.json                # Root workspace
├── pnpm-workspace.yaml
├── turbo.json
└── AGENTS.md                   # Monorepo guidance
```

## Steps

### 1. Create Directory Structure

Create `apps/` and `libs/` directories for the monorepo layout.

### 2. Move Template into apps/

Use `git mv` to preserve history. Move these files into `apps/web/`:

**App code:**
- `src/`
- `public/`

**Config files:**
- `package.json`
- `tsconfig.json`
- `next.config.ts`
- `postcss.config.mjs`
- `biome.jsonc`
- `vitest.config.mts`
- `components.json`

**Environment (untracked, use regular `mv`):**
- `.env.local`
- `.env.example`

Update the moved app's `package.json`:
- Change `name` to a scoped package name (e.g., `@your-project/web`)

### 3. Create Root Configuration

Now that the original `package.json` is moved, create root configuration files.

**`package.json`** (root):
```json
{
  "name": "your-project",
  "private": true,
  "packageManager": "pnpm@10.12.4",
  "scripts": {
    "dev": "turbo dev",
    "build": "turbo build",
    "lint": "turbo lint",
    "type-check": "turbo type-check",
    "test": "turbo test",
    "clean": "turbo clean"
  },
  "devDependencies": {
    "turbo": "^2.5.4"
  }
}
```

**`pnpm-workspace.yaml`**:
```yaml
packages:
  - apps/*
  - libs/*
```

**`turbo.json`**:
```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalEnv": [
    "NEXT_PUBLIC_POSTHOG_KEY",
    "NEXT_PUBLIC_POSTHOG_HOST"
  ],
  "tasks": {
    "dev": {
      "cache": false,
      "persistent": true
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "!.next/cache/**"],
      "env": [
        "NEXT_PUBLIC_POSTHOG_KEY",
        "NEXT_PUBLIC_POSTHOG_HOST"
      ]
    },
    "lint": {
      "dependsOn": ["^build"]
    },
    "type-check": {
      "dependsOn": ["^build"]
    },
    "test": {
      "dependsOn": ["^build"]
    },
    "clean": {
      "cache": false
    }
  }
}
```

**Important:** Add all `NEXT_PUBLIC_*` and other environment variables your app uses to both `globalEnv` (for dev) and the `build.env` array. Turborepo needs explicit env var declarations for proper caching.

### 4. Promote CI and Tooling to Root

Move `.github/` to the monorepo root. Update CI workflows to use `pnpm --filter @your-project/web` for app-specific commands.

### 5. Create Root AGENTS.md

Document the monorepo structure, app purposes, and common commands for AI-assisted development.

### 6. Configure VSCode for Monorepo

Update `.gitignore` to track shared VSCode settings:

```gitignore
.vscode/*
!.vscode/extensions.json
!.vscode/settings.json
```

Create `.vscode/settings.json` with Biome configured for monorepo:

```json
{
  "editor.defaultFormatter": "biomejs.biome",
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": {
    "source.fixAll.biome": "explicit"
  },
  "biome.lsp.bin": "./apps/web/node_modules/@biomejs/biome/bin/biome",
  "[jsonc]": {
    "editor.defaultFormatter": "biomejs.biome"
  }
}
```

**Note:** The `biome.lsp.bin` path must point to the Biome binary in the app's `node_modules`. Adjust based on your app name.

### 7. Clean Up

- Remove redundant `pnpm-lock.yaml` and `pnpm-workspace.yaml` from app directories (only root should have these)
- Update root `.gitignore` for monorepo patterns (`.turbo`, nested build outputs)

### 8. Verify

```bash
pnpm install
pnpm --filter @your-project/web dev
pnpm build
```

## Context-Efficient Commands

The template includes a `silent` script for AI-assisted development. Promote this to the root `package.json`:

```json
{
  "scripts": {
    "silent": "./scripts/run-silent.sh"
  }
}
```

Copy `scripts/run-silent.sh` from the app to the root and ensure it's executable (`chmod +x scripts/run-silent.sh`). Then use filter syntax:

```bash
pnpm --filter @your-project/web silent "Type check" "pnpm type-check"
pnpm --filter @your-project/web silent "Lint" "pnpm lint"
pnpm --filter @your-project/web silent "Build" "pnpm build"
```

## Claude Code: Enforce Root Commands with a Hook

In a monorepo, Claude Code tends to `cd` into app directories before running commands. This breaks the `pnpm --filter` workflow and loses the root context. A `PreToolUse` hook can block `cd` commands and teach Claude the correct pattern.

### 1. Create the Hook Script

```bash
# .claude/hooks/enforce-root-commands.sh
#!/bin/bash
# Block 'cd' commands and suggest using pnpm --filter from root instead

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty')

if [[ "$COMMAND" =~ ^cd[[:space:]] ]]; then
  cat >&2 <<'MSG'
Blocked: Do not use 'cd' in this monorepo. Run commands from root using pnpm --filter instead.

Examples:
  cd apps/web && pnpm test  →  pnpm --filter @your-project/web test
  cd apps/web && pnpm dev   →  pnpm --filter @your-project/web dev

For context-efficient commands:
  pnpm --filter @your-project/web silent "Label" "pnpm <cmd>"
MSG
  exit 2
fi

exit 0
```

Make it executable: `chmod +x .claude/hooks/enforce-root-commands.sh`

### 2. Register the Hook

Add to `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": ".claude/hooks/enforce-root-commands.sh"
          }
        ]
      }
    ]
  }
}
```

### How It Works

- **Event:** `PreToolUse` fires before any tool execution
- **Matcher:** Only triggers on `Bash` tool calls
- **Detection:** Checks if the command starts with `cd`
- **Blocking:** Exit code 2 sends the stderr message back to Claude as feedback (not an error — a course correction)
- **Result:** Claude sees the guidance and rewrites the command using `pnpm --filter`

Customize the examples in the heredoc to match your scoped package names.

## Key Patterns

- **Scoped package names:** `@your-project/app-name` convention
- **Filter commands:** `pnpm --filter @your-project/web <command>`
- **Root commands:** `pnpm dev` runs all apps via Turborepo
- **Lockfile at root only:** Single `pnpm-lock.yaml` for the entire workspace
- **Env vars in turbo.json:** Declare all environment variables for proper cache invalidation
- **Hook-enforced root context:** Use a `PreToolUse` hook to block `cd` and guide Claude toward `--filter`
