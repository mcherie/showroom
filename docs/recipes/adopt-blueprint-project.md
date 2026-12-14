# Adopting a Blueprint Project into a Monorepo

Take an existing "blueprint" project (a POC or prototype with technical debt) and restructure it as a monorepo alongside a fresh foundation app based on this template.

**Use case:** You have a working prototype that's accumulated technical debt, but you want to preserve it for reference while starting fresh with better architecture.

## Goal

Transform an existing project into:

```
your-project/
├── apps/
│   ├── blueprint/              # Existing POC (moved here)
│   └── foundation/             # Fresh start from this template
├── libs/                       # Shared packages (future)
├── package.json                # Root workspace
├── pnpm-workspace.yaml
├── turbo.json
└── AGENTS.md                   # Monorepo guidance
```

## Steps

### 1. Create Directory Structure

From your existing blueprint project root, create `apps/` and `libs/` directories.

### 2. Move Blueprint into apps/

Use `git mv` to preserve history. Move your existing app code and config files into `apps/blueprint/`.

Common files to move for a Next.js app:
- **App code:** `src/` or `app/`, `public/`, `lib/`, `components/` (varies by project structure)
- **Config:** `package.json`, `tsconfig.json`, `next.config.ts`, `tailwind.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `components.json`
- **Environment:** `.env.local`, `.env.example`

Update the moved app's `package.json`:
- Change `name` to a scoped package name (e.g., `@your-project/blueprint`)

**Supabase:** If your blueprint has a `supabase/` directory, move it into `apps/blueprint/supabase/` to keep it isolated to that app. Each app in the monorepo can have its own Supabase instance.

**Path alias fix:** If your blueprint doesn't use a `src/` directory, ensure `tsconfig.json` paths are correct:
```json
{
  "compilerOptions": {
    "paths": {
      "@/*": ["./*"]
    }
  }
}
```

### 3. Clone This Template as Foundation App

```bash
gh repo clone rangle/agentic-next-template apps/foundation
rm -rf apps/foundation/.git
```

Update `apps/foundation/package.json`:
- Change `name` to `@your-project/foundation`
- Set a different dev port than blueprint to avoid conflicts

Follow [reset-template.md](./reset-template.md) to remove the demo code from foundation.

### 4. Create Root Configuration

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

**Important:** Add all environment variables used by both apps to `globalEnv` and `build.env`. Each app may have different env vars.

### 5. Promote Foundation CI to Root

Move `.github/` from foundation to root:
```bash
mv apps/foundation/.github .
```

Update CI workflows to target the foundation app using `pnpm --filter @your-project/foundation`.

Delete any old CI from blueprint:
```bash
rm -rf apps/blueprint/.github
```

### 6. Create AGENTS.md Files

**Root `AGENTS.md`** - Monorepo overview:
- Structure diagram
- App purposes (blueprint = POC sandbox, foundation = primary app)
- Common commands with filter syntax
- Guidelines for where new code goes

**`apps/blueprint/AGENTS.md`** - Add a notice that this is the POC sandbox, keep existing technical details for reference.

**`apps/foundation/AGENTS.md`** - Focus on your actual project goals, remove template boilerplate.

### 7. Configure VSCode for Monorepo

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
  "biome.lsp.bin": "./apps/foundation/node_modules/@biomejs/biome/bin/biome",
  "[jsonc]": {
    "editor.defaultFormatter": "biomejs.biome"
  }
}
```

**Note:** Point `biome.lsp.bin` to the foundation app's Biome binary since it has the modern tooling.

### 8. Clean Up

- Remove redundant `pnpm-lock.yaml` and `pnpm-workspace.yaml` from app directories
- Each app needs its own `.env.local` with appropriate values
- Update root `.gitignore` for monorepo patterns (`.turbo`, nested build outputs)

### 9. Verify

```bash
pnpm install
pnpm --filter @your-project/blueprint dev
pnpm --filter @your-project/foundation dev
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

Copy `scripts/run-silent.sh` from foundation to the root and ensure it's executable (`chmod +x scripts/run-silent.sh`). Then use filter syntax:

```bash
pnpm --filter @your-project/foundation silent "Type check" "pnpm type-check"
pnpm --filter @your-project/foundation silent "Lint" "pnpm lint"
pnpm --filter @your-project/foundation silent "Build" "pnpm build"
```

## Key Patterns

- **Blueprint is for reference:** Quick experiments, client demos, existing patterns to learn from
- **Foundation is for shipping:** Clean architecture, modern tooling, production-quality code
- **Don't port code directly:** Reference blueprint patterns, but rebuild cleanly in foundation
- **Separate environments:** Each app has its own `.env.local`
- **CI targets foundation:** Run checks on the foundation app, blueprint is a sandbox
