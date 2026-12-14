# Setting Up Supabase with Branching Support

Add Supabase to your project with schema-driven migrations and PR preview branching.

**Use case:** You need a database with Row Level Security, auth, and isolated preview environments for each PR.

## Goal

Set up Supabase with:
- **Declarative schemas** - Edit SQL files, generate migrations via diff
- **Local development** - Full Supabase stack running locally
- **Seed data** - Demo user for local testing
- **PR branching** - Each pull request gets its own isolated database
- **Migration guard (optional)** - A Claude Code hook that blocks hand-written schema migrations

## Directory Structure

### Single App (This Template)

```
your-project/
├── supabase/
│   ├── config.toml              # Supabase configuration
│   ├── schemas/                 # Declarative schema files
│   │   ├── 01_tables.sql
│   │   ├── 02_indexes.sql
│   │   ├── 03_functions.sql
│   │   ├── 04_triggers.sql
│   │   ├── 05_rls.sql
│   │   ├── 06_grants.sql
│   │   └── 07_storage.sql
│   ├── migrations/              # Generated migrations (don't edit directly)
│   ├── seed.sql                 # Demo user for local dev
│   └── AGENTS.md                # Schema workflow guidance
├── src/
│   └── lib/
│       └── database.types.ts    # Generated types
└── package.json
```

### Monorepo (Multiple Apps)

If you have multiple apps that might need separate Supabase instances (e.g., blueprint + foundation):

```
your-project/
├── supabase/                    # Primary app's Supabase
│   ├── config.toml              # Port 5451x configuration
│   └── ...
├── apps/
│   ├── foundation/
│   │   └── src/lib/database.types.ts
│   └── blueprint/
│       └── supabase/            # Blueprint's Supabase (if needed)
│           └── config.toml      # Port 5450x configuration
└── libs/
    └── database/                # Optional: shared types package
        ├── package.json
        └── src/types.ts
```

**Note:** Only create separate Supabase instances if apps need different schemas. Most monorepos share one database.

## Steps

### 1. Initialize Supabase

From the project root:

```bash
supabase init
```

This creates `supabase/` with a default `config.toml`.

**VSCode/Cursor tip:** Add `bungcip.better-toml` to `.vscode/extensions.json` for syntax highlighting and validation when editing `config.toml`.

### 2. Configure Ports (Monorepo Only)

**Skip this step for single-app projects.**

If you have multiple Supabase instances in a monorepo, configure unique ports to avoid conflicts.

Edit `supabase/config.toml`:

```toml
project_id = "your-project-foundation"

[api]
port = 54511

[db]
port = 54512
shadow_port = 54513

[db.pooler]
port = 54514

[studio]
port = 54515

[inbucket]
port = 54516

[analytics]
port = 54517

[edge_runtime]
inspector_port = 54518
```

Use a different port range (e.g., 5450x) for each additional instance.

### 3. Create Schema Files

For Postgres type, key, index, constraint, and RLS conventions to apply while writing these files, see the [PostgreSQL Schema Design Reference](#appendix-postgresql-schema-design-reference) appendix at the end of this recipe.

Create `supabase/schemas/` with these files:

**`01_tables.sql`** - Table definitions:
```sql
-- Schema: Tables

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Add more tables as needed
```

**`02_indexes.sql`** - Index definitions:
```sql
-- Schema: Indexes
-- Add indexes here
```

**`03_functions.sql`** - Database functions:
```sql
-- Schema: Functions
-- Add stored procedures here
```

**`04_triggers.sql`** - Trigger definitions:
```sql
-- Schema: Triggers

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

**`05_rls.sql`** - Row Level Security policies:
```sql
-- Schema: RLS Policies

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own data"
ON users FOR SELECT TO authenticated
USING (id = auth.uid());

CREATE POLICY "Users can update own data"
ON users FOR UPDATE TO authenticated
USING (id = auth.uid());
```

**`06_grants.sql`** - Permission grants:
```sql
-- Schema: Grants
-- Add explicit grants if needed beyond RLS
```

**`07_storage.sql`** - Storage bucket policies:
```sql
-- Schema: Storage Policies

CREATE POLICY "Users can upload to own folder"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'user-uploads'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can read own files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'user-uploads'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can delete own files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'user-uploads'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
```

### 4. Create Seed Data

Create `supabase/seed.sql` with a demo user for local development:

```sql
-- Demo user for local development
-- Credentials: demo@example.com / demo2024

INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change,
  email_change_token_new,
  email_change_token_current,
  phone_change,
  phone_change_token,
  reauthentication_token,
  is_sso_user,
  is_anonymous
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'demo@example.com',
  crypt('demo2024', gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}'::jsonb,
  '{"full_name": "Demo User"}'::jsonb,
  now(),
  now(),
  '', '', '', '', '', '', '', '',
  false,
  false
)
ON CONFLICT (id) DO NOTHING;

-- Create identity for email login
INSERT INTO auth.identities (
  id,
  user_id,
  provider_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  '11111111-1111-1111-1111-111111111111',
  'demo@example.com',
  '{"sub": "11111111-1111-1111-1111-111111111111", "email": "demo@example.com"}'::jsonb,
  'email',
  now(),
  now(),
  now()
)
ON CONFLICT (provider_id, provider) DO NOTHING;

-- Link to public.users table
INSERT INTO users (id) VALUES ('11111111-1111-1111-1111-111111111111')
ON CONFLICT (id) DO NOTHING;
```

Enable seeding in `config.toml`:

```toml
[db.seed]
enabled = true
sql_paths = ["./seed.sql"]
```

### 5. Add Package Scripts

Add Supabase commands to `package.json`:

```json
{
  "scripts": {
    "db:start": "supabase start --local",
    "db:stop": "supabase stop --local",
    "db:status": "supabase status",
    "db:reset": "supabase db reset --local",
    "db:migrate": "supabase migration up --local",
    "db:diff": "supabase db diff --local -f",
    "db:types": "supabase gen types typescript --local > src/lib/database.types.ts"
  },
  "devDependencies": {
    "supabase": "^2.23.4"
  }
}
```

**Monorepo variant:** Adjust the types output path or create a shared `libs/database` package:

```json
{
  "scripts": {
    "db:types": "supabase gen types typescript --local > libs/database/src/types.ts"
  }
}
```

### 6. Create AGENTS.md

Create `supabase/AGENTS.md` to document the workflow:

```markdown
# Supabase Schema Management

This project uses **declarative schemas**. Edit schema files, then generate migrations via diff.

**IMPORTANT:** ALWAYS follow this workflow when modifying the database. NEVER create migration files manually.

## Workflow

1. **Edit schema files** in `supabase/schemas/`:
   - `01_tables.sql` - Table definitions
   - `02_indexes.sql` - Indexes
   - `03_functions.sql` - Database functions
   - `04_triggers.sql` - Triggers
   - `05_rls.sql` - Row Level Security policies
   - `06_grants.sql` - Permissions
   - `07_storage.sql` - Storage policies

   **Note:** Do not create new schema files. Add changes to the appropriate existing file.

2. **Generate migration** (requires Supabase running):
   ```bash
   pnpm db:diff <migration_name>
   ```

3. **Test locally** by resetting the database:
   ```bash
   pnpm db:reset
   ```
   This applies migrations and runs seed data, giving you a consistent test environment that reflects how branching will setup a preview environment for your PR.

4. **Push to a branch** - Supabase branching creates an isolated database for your PR. The preview deployment connects to this branch database automatically.

5. **Merge to main** - This deploys the migration to production. Only merge after testing on the branch.

## Local URLs

- **Studio:** http://localhost:54323 (or custom port from config.toml)
- **API:** http://localhost:54321
- **Inbucket (email):** http://localhost:54324

Run `supabase status -o env` to get all local connection values in `.env` format.

## Seed Data

`seed.sql` contains a demo user for local development.
Check the file for credentials.
```

### 7. Generate Initial Migration

Start Supabase and generate the initial migration:

```bash
pnpm install
pnpm db:start
pnpm db:diff initial_schema
pnpm db:reset
pnpm db:types
```

### 8. Update Environment Variables

Add Supabase environment variables to `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<from supabase status output>
SUPABASE_SERVICE_ROLE_KEY=<from supabase status output>
```

**Tip:** Run `supabase status -o env` to output values in `.env` format you can copy directly.

## Supabase Branching (PR Previews)

Supabase branching creates isolated database instances for each PR, giving you safe environments to test schema changes before production.

**Why this matters for AI-assisted development:** Branching is essential for agentic workflows. When AI agents propose schema changes or migrations, developers can validate those contributions in isolated preview environments without risking production data. Each PR gets its own database with seed data, making it easy to test AI-generated code against realistic scenarios before merging.

### Step 1: Create Supabase Project

1. Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard)
2. Note your project reference ID (found in Project Settings → General)

### Step 2: Link Local Project

```bash
supabase link --project-ref <your-project-ref>
```

### Step 3: Connect GitHub Integration

In Supabase Dashboard, go to **Project Settings → Integrations → GitHub**:

![GitHub Integration](./supabase-github-integration.png)

Configure these settings:
- **GitHub Repository**: Select your repo
- **Supabase directory**: Path to your `supabase/` folder (`.` if at root, or `apps/your-app` for monorepos)
- **Deploy to production**: Enable - deploys migrations on merge to main
- **Production branch name**: `main` (or your default branch)
- **Automatic branching**: Enable - creates preview branches for every PR
- **Supabase changes only**: Enable - only creates branches when `supabase/` files change

### Step 4: Connect Vercel Integration

In Supabase Dashboard, go to **Project Settings → Integrations → Vercel**:

![Vercel Integration](./supabase-vercel-integration.png)

Configure these settings:
1. Connect your Vercel team and select your project
2. **Sync environment variables**:
   - ✅ **Production** - Syncs to production environment
   - ✅ **Preview** - Syncs to preview environments (important!)
   - ❌ **Development** - Use local Supabase instead
3. Set prefix to `NEXT_PUBLIC_` for client-side variables

**Important:** After enabling Preview sync, click **Resync environment variables**. This ensures existing preview deployments (without a Supabase branch) connect to the main database by default.

### How It Works

Once both integrations are configured:

1. **PR opened** → Supabase creates an isolated branch database
2. **Migrations applied** → Branch gets your schema changes
3. **Vercel preview** → Automatically connects to the branch database
4. **PR merged** → Migrations apply to production, branch is deleted

Environment variables are injected automatically - no manual configuration needed per PR.

### Branch Workflow

1. Create feature branch
2. Modify schema files in `supabase/schemas/`
3. Generate migration: `pnpm db:diff my_feature`
4. Test locally: `pnpm db:reset`
5. Push to GitHub
6. PR creates Supabase branch automatically
7. Preview deployment uses branch database with seed data
8. Test changes in isolation
9. Merge PR → migrations apply to production

### Optional: Persistent Staging Branch

If you want a dedicated staging environment (not tied to PRs):

1. In Supabase Dashboard, create a **persistent branch** (won't be deleted)
2. Configure a separate Vercel project or environment for staging
3. Set up GitHub integration for that branch **without** automatic branching
4. Configure Vercel integration to sync **only Preview** variables to staging

This gives you a stable staging database that persists across deployments.

## Guard Migration Authoring (Claude Code Hook)

**Optional.** This section assumes the declarative workflow above: schemas in `supabase/schemas/01_tables.sql` ... `07_storage.sql`, and migrations generated by `pnpm db:diff`. If your project writes migrations by hand, skip it.

`supabase/AGENTS.md` tells agents never to write migrations by hand, but an instruction is not a check. This hook makes Claude Code refuse to write a new migration file that holds schema DDL, and its message points back at the workflow.

| Write | Result |
|---|---|
| New file in `supabase/migrations/` with `CREATE`, `ALTER` or `DROP` | Blocked |
| New data-only migration (`INSERT`, `UPDATE`, `DELETE`, or grants alone) | Allowed: `supabase db diff` compares schema and never emits data changes |
| Overwrite of an existing migration | Allowed: you hand-add column and function grants to a generated file, because the diff does not emit them |
| New DDL file with `-- hand-written-ddl: <reason>` in its first five lines | Allowed: the Docker-unavailable fallback |
| Anything outside `supabase/migrations/*.sql` | Allowed |

DDL inside `--` comment lines does not count. The hook needs `jq`. Without it, the hook allows everything.

### Guard Step 1: Add the Hook

Create `.claude/hooks/guard-migrations.sh` and make it executable (`chmod +x .claude/hooks/guard-migrations.sh`):

```bash
#!/bin/bash
# PreToolUse(Write): block writing a NEW file in supabase/migrations/ that holds
# schema DDL (CREATE / ALTER / DROP), and point at the declarative workflow:
# edit supabase/schemas/*.sql, then `pnpm db:diff <name>` generates the migration.
#
# Allowed: a data-only migration (INSERT / UPDATE / DELETE, or grants alone),
# which `supabase db diff` never generates; overwriting a file that already
# exists (hand-added grants on a generated migration); and a new DDL file whose
# first five lines carry `-- hand-written-ddl: <reason>`, the Docker-unavailable
# fallback in supabase/AGENTS.md.
#
# Blind spots: a file created through Bash (a heredoc, `supabase migration new`
# then an Edit) is not seen. Code review and the Supabase branch replay on the
# PR are the backstop.
#
# Fails open: without jq it allows everything. To disable it, remove its
# PreToolUse entry from .claude/settings.json.
# Test: .claude/hooks/guard-migrations.test.sh

INPUT=$(cat)

# Fast path: most writes are nowhere near the migrations folder.
case "$INPUT" in
  *supabase/migrations/*) ;;
  *) exit 0 ;;
esac
command -v jq >/dev/null 2>&1 || exit 0

FILE=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
case "$FILE" in
  supabase/migrations/*.sql | */supabase/migrations/*.sql) ;;
  *) exit 0 ;;
esac

# A relative path is relative to the session's cwd.
case "$FILE" in
  /*) ABS=$FILE ;;
  *)
    CWD=$(printf '%s' "$INPUT" | jq -r '.cwd // empty' 2>/dev/null)
    ABS="${CWD:-$PWD}/$FILE"
    ;;
esac
[ -e "$ABS" ] && exit 0

CONTENT=$(printf '%s' "$INPUT" | jq -r '.tool_input.content // empty' 2>/dev/null)
printf '%s\n' "$CONTENT" | head -5 | grep -Eq '^[[:space:]]*--[[:space:]]*hand-written-ddl:[[:space:]]*[^[:space:]]' && exit 0

# DDL at the start of a line, ignoring `--` comment lines.
if printf '%s\n' "$CONTENT" | grep -Ev '^[[:space:]]*--' | grep -Eiq '^[[:space:]]*(CREATE|ALTER|DROP)[[:space:]]'; then
  cat >&2 <<'MSG'
Blocked: schema migrations are generated, not hand-written.

  1. Edit the matching file in supabase/schemas/ (01_tables.sql ... 07_storage.sql).
  2. pnpm db:diff <migration_name>     (needs pnpm db:start)
  3. Hand-add to the generated file only what the diff cannot emit (column and
     function grants). See supabase/AGENTS.md.

A data-only migration (INSERT / UPDATE / DELETE) is not blocked. If Docker is
unreachable, supabase/AGENTS.md has the fallback: update supabase/schemas/ in the
same change and start the file with `-- hand-written-ddl: <reason>`.
MSG
  exit 2
fi

exit 0
```

### Guard Step 2: Add the Fixture Test

Create `.claude/hooks/guard-migrations.test.sh`. It feeds the hook 20 PreToolUse payloads and checks which are blocked:

```bash
#!/usr/bin/env bash
# Fixture test for guard-migrations.sh: feeds the hook PreToolUse payloads and
# checks which are blocked (exit 2) and which pass (exit 0).
# Run: bash .claude/hooks/guard-migrations.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")" && pwd)/guard-migrations.sh"
command -v jq >/dev/null 2>&1 || { echo "SKIP: jq not installed (the hook allows everything without it)"; exit 0; }
fail=0
passed=0

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/supabase/migrations" "$tmp/supabase/schemas"
existing="$tmp/supabase/migrations/20260101000000_generated.sql"
echo "CREATE TABLE generated ();" > "$existing"

check() { # expect(block|allow) label file_path content [cwd]
  local expect=$1 label=$2 path=$3 content=$4 cwd=${5:-$tmp} code got
  jq -cn --arg p "$path" --arg c "$content" --arg d "$cwd" \
    '{tool_name:"Write",cwd:$d,tool_input:{file_path:$p,content:$c}}' | "$hook" 2>/dev/null
  code=$?
  case $code in 2) got=block ;; 0) got=allow ;; *) got="exit $code" ;; esac
  if [ "$got" = "$expect" ]; then
    echo "ok   $expect  $label"; passed=$((passed + 1))
  else
    echo "FAIL expected $expect, got $got  $label"; fail=1
  fi
}

new="$tmp/supabase/migrations/20260102000000_new.sql"

# Hand-written schema DDL in a new migration file.
check block 'new file: CREATE TABLE' "$new" 'CREATE TABLE public.widgets (id uuid primary key);'
check block 'new file: lower-case alter table' "$new" 'alter table public.users add column note text;'
check block 'new file: CREATE OR REPLACE FUNCTION' "$new" $'-- adds a helper\nCREATE OR REPLACE FUNCTION public.f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;'
check block 'new file: DROP POLICY after a lock_timeout' "$new" $'SET LOCAL lock_timeout = \'5s\';\nDROP POLICY "x" ON public.users;'
check block 'new file: indented DDL mixed with DML' "$new" $'INSERT INTO t VALUES (1);\n  ALTER TABLE t ADD COLUMN c int;'
check block 'new file: relative path resolved from cwd' 'supabase/migrations/20260102000001_rel.sql' 'CREATE INDEX i ON t (c);'

# Data-only migrations are hand-written by necessity.
check allow 'new file: INSERT only' "$new" $'INSERT INTO public.widgets (id) VALUES (1)\nON CONFLICT (id) DO NOTHING;'
check allow 'new file: UPDATE backfill' "$new" 'UPDATE public.widgets SET owner_id = u.id FROM users u WHERE true;'
check allow 'new file: grants alone' "$new" 'GRANT UPDATE (note) ON TABLE public.users TO authenticated;'
check allow 'new file: DDL only inside a comment' "$new" $'-- this used to say: ALTER TABLE t ...\n-- DROP TABLE t;\nDELETE FROM t WHERE stale;'

# The Docker-unavailable fallback, and the marker's limits.
check allow 'new file: DDL with the hand-written-ddl marker' "$new" $'-- hand-written-ddl: Docker unreachable on this machine\nCREATE TABLE public.widgets ();'
check block 'new file: marker with no reason' "$new" $'-- hand-written-ddl:\nCREATE TABLE public.widgets ();'
check block 'new file: marker below line 5' "$new" $'-- a\n-- b\n-- c\n-- d\n-- e\n-- hand-written-ddl: late\nCREATE TABLE public.widgets ();'

# Hand-adding grants to a generated migration rewrites a file that exists.
check allow 'existing file: overwrite with DDL' "$existing" $'CREATE TABLE generated ();\nGRANT SELECT ON generated TO authenticated;'

# Files that are not migrations.
check allow 'schema file: CREATE TABLE' "$tmp/supabase/schemas/01_tables.sql" 'CREATE TABLE public.widgets ();'
check allow 'migrations folder, not .sql' "$tmp/supabase/migrations/README.md" 'CREATE TABLE in prose'
check allow 'a doc that mentions supabase/migrations/' "$tmp/docs/notes.md" 'see supabase/migrations/x.sql: CREATE TABLE t ();'
check allow 'ordinary source file' "$tmp/src/lib/x.ts" 'export const x = 1;'

# An Edit payload (no content) and a Bash payload pass straight through.
printf '{"tool_name":"Edit","tool_input":{"file_path":"%s","old_string":"a","new_string":"CREATE TABLE t ();"}}' "$existing" | "$hook" 2>/dev/null
if [ $? -eq 0 ]; then echo "ok   allow  Edit of an existing migration"; passed=$((passed + 1)); else echo "FAIL Edit of an existing migration was blocked"; fail=1; fi
printf '{"tool_name":"Bash","tool_input":{"command":"ls supabase/migrations/"}}' | "$hook" 2>/dev/null
if [ $? -eq 0 ]; then echo "ok   allow  Bash command naming the folder"; passed=$((passed + 1)); else echo "FAIL Bash command was blocked"; fail=1; fi

[ $fail -eq 0 ] && echo "PASS ($passed checks)" || echo "FAILED"
exit $fail
```

Run it with `bash .claude/hooks/guard-migrations.test.sh`. It ends with `PASS (20 checks)`. It calls the hook directly, so a missing executable bit fails every check.

### Guard Step 3: Register the Hook and the Database Permission Rules

Merge these entries into `.claude/settings.json`. Add the hook object to the existing `PreToolUse` array, and the rules to the existing `permissions` object:

```json
{
  "permissions": {
    "ask": [
      "Bash(*supabase db push*)"
    ],
    "deny": [
      "Bash(*supabase db reset*--linked*)",
      "Bash(*supabase db reset*--db-url*)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Write",
        "hooks": [
          {
            "type": "command",
            "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-migrations.sh"
          }
        ]
      }
    ]
  }
}
```

The permission rules cover the project you linked in "Step 2: Link Local Project" under Supabase Branching:

- `supabase db push` applies migrations to the linked remote database. The `ask` rule makes Claude Code ask before it runs. Supabase branching and the GitHub integration apply migrations for you, so an agent rarely needs it.
- `supabase db reset --linked` or `--db-url` wipes a remote database. The `deny` rules block both. `pnpm db:reset` (`--local`) is unaffected.

### Guard Step 4: Run the Test in CI

The hook fails open, so an edit that breaks it would merge green and stop guarding. The test skips without `jq`, so the step fails if `jq` is missing. `ubuntu-latest` ships it.

If the `Test & Lint` job in `.github/workflows/ci.yml` already has a `Claude Code hook tests` step, append the last line below to its `run` block. Otherwise add the whole step after `Run Vitest tests`:

```yaml
      # The hook fails open, so a broken edit would merge green and silently
      # stop guarding. The test skips without jq, so a missing jq fails here.
      - name: Claude Code hook tests
        run: |
          command -v jq >/dev/null || { echo "jq is required for the hook tests"; exit 1; }
          bash .claude/hooks/guard-migrations.test.sh
```

### Guard Step 5: Document the Exceptions in `supabase/AGENTS.md`

The hook allows three things that the `supabase/AGENTS.md` from "6. Create AGENTS.md" forbids. Add all three, so the instructions and the hook agree:

```markdown
## Exceptions

- **Data-only migrations are hand-written.** `pnpm db:diff` compares schema and never emits data changes. Reference data and backfills ship as hand-written `INSERT` / `UPDATE` / `DELETE` migrations. Such a file must touch no schema objects. If it needs one, that half goes through `pnpm db:diff`.
- **Grants the diff does not emit.** `pnpm db:diff` does not emit column-level or function grants. Add them to `06_grants.sql`, then hand-add only the delta to the generated migration.
- **Docker unavailable.** `pnpm db:diff` needs Docker. If Docker is genuinely unreachable, you may hand-write a DDL migration only if you update the matching `supabase/schemas/*.sql` files in the same change. Start the file with `-- hand-written-ddl: <reason>`, which lets it past the hook. Regenerate it with `pnpm db:diff` once Docker is available.
```

### Blind Spots

- The hook sees only the Write tool. A file created through Bash, such as a heredoc or `supabase migration new` followed by an Edit, passes unchecked. Code review and the Supabase branch database on the PR are the backstop.
- It checks content, not intent. A data-only migration with a mistake in it passes.
- It does not check that `supabase/schemas/` matches the migrations. After a hand-written fallback, run `pnpm db:diff` on a machine with Docker and confirm it produces no new migration.

### Disable It

Remove the hook's `PreToolUse` entry from `.claude/settings.json`. Delete the two scripts and the test's line in the CI step too, or CI fails on a missing file.

## Verification Checklist

After setup, verify:

- [ ] `pnpm db:start` runs without errors
- [ ] `pnpm db:status` shows all services running
- [ ] Studio accessible at the configured port
- [ ] Demo user can log in (check seed.sql for credentials)
- [ ] `pnpm db:types` generates types
- [ ] App connects to local instance (check .env.local)
- [ ] If you added the migration guard: `bash .claude/hooks/guard-migrations.test.sh` prints `PASS (20 checks)`

## Common Issues

### Port Conflicts (Monorepo)
If running multiple Supabase instances, ensure each has unique ports in config.toml.

### Types Not Updating
Run `pnpm db:reset` then `pnpm db:types`. Types are generated from the running database.

### Seed Data Not Loading
Check `config.toml` has `[db.seed] enabled = true` and `sql_paths = ["./seed.sql"]`.

### Migration Drift
If schema files and migrations diverge, reset with `pnpm db:reset` which applies migrations fresh.

## Key Patterns

- **Schema files are the source of truth** - Edit schemas, generate migrations
- **Never edit migrations directly** - They're generated artifacts
- **One seed.sql for local dev** - Contains demo data for testing
- **Branching for safe iteration** - Test schema changes in isolation before production

## Appendix: PostgreSQL Schema Design Reference

When authoring the schema files in "3. Create Schema Files" (`supabase/schemas/*.sql`), follow these Postgres conventions — Supabase runs Postgres, so all of it applies directly. (This reference was previously a standalone skill; it is inlined here so the recipe is self-contained.)

### Core Rules

- Define a **PRIMARY KEY** for reference tables (users, orders, etc.). Not always needed for time-series/event/log data. When used, prefer `BIGINT GENERATED ALWAYS AS IDENTITY`; use `UUID` only when global uniqueness/opacity is needed.
- **Normalize first (to 3NF)** to eliminate data redundancy and update anomalies; denormalize **only** for measured, high-ROI reads where join performance is proven problematic. Premature denormalization creates maintenance burden.
- Add **NOT NULL** everywhere it’s semantically required; use **DEFAULT**s for common values.
- Create **indexes for access paths you actually query**: PK/unique (auto), **FK columns (manual!)**, frequent filters/sorts, and join keys.
- Prefer **TIMESTAMPTZ** for event time; **NUMERIC** for money; **TEXT** for strings; **BIGINT** for integer values, **DOUBLE PRECISION** for floats (or `NUMERIC` for exact decimal arithmetic).

### PostgreSQL “Gotchas”

- **Identifiers**: unquoted → lowercased. Avoid quoted/mixed-case names. Convention: use `snake_case` for table/column names.
- **Unique + NULLs**: UNIQUE allows multiple NULLs. Use `UNIQUE (...) NULLS NOT DISTINCT` (PG15+) to restrict to one NULL.
- **FK indexes**: PostgreSQL **does not** auto-index FK columns. Add them.
- **No silent coercions**: length/precision overflows error out (no truncation). Example: inserting 999 into `NUMERIC(2,0)` fails with error, unlike some databases that silently truncate or round.
- **Sequences/identity have gaps** (normal; don't "fix"). Rollbacks, crashes, and concurrent transactions create gaps in ID sequences (1, 2, 5, 6...). This is expected behavior—don't try to make IDs consecutive.
- **Heap storage**: no clustered PK by default (unlike SQL Server/MySQL InnoDB); `CLUSTER` is one-off reorganization, not maintained on subsequent inserts. Row order on disk is insertion order unless explicitly clustered.
- **MVCC**: updates/deletes leave dead tuples; vacuum handles them—design to avoid hot wide-row churn.

### Data Types

- **IDs**: `BIGINT GENERATED ALWAYS AS IDENTITY` preferred (`GENERATED BY DEFAULT` also fine); `UUID` when merging/federating/used in a distributed system or for opaque IDs. Generate with `uuidv7()` (preferred if using PG18+) or `gen_random_uuid()` (if using an older PG version).
- **Integers**: prefer `BIGINT` unless storage space is critical; `INTEGER` for smaller ranges; avoid `SMALLINT` unless constrained.
- **Floats**: prefer `DOUBLE PRECISION` over `REAL` unless storage space is critical. Use `NUMERIC` for exact decimal arithmetic.
- **Strings**: prefer `TEXT`; if length limits needed, use `CHECK (LENGTH(col) <= n)` instead of `VARCHAR(n)`; avoid `CHAR(n)`. Use `BYTEA` for binary data. Large strings/binary (>2KB default threshold) automatically stored in TOAST with compression. TOAST storage: `PLAIN` (no TOAST), `EXTENDED` (compress + out-of-line), `EXTERNAL` (out-of-line, no compress), `MAIN` (compress, keep in-line if possible). Default `EXTENDED` usually optimal. Control with `ALTER TABLE tbl ALTER COLUMN col SET STORAGE strategy` and `ALTER TABLE tbl SET (toast_tuple_target = 4096)` for threshold. Case-insensitive: for locale/accent handling use non-deterministic collations; for plain ASCII use expression indexes on `LOWER(col)` (preferred unless column needs case-insensitive PK/FK/UNIQUE) or `CITEXT`.
- **Money**: `NUMERIC(p,s)` (never float).
- **Time**: `TIMESTAMPTZ` for timestamps; `DATE` for date-only; `INTERVAL` for durations. Avoid `TIMESTAMP` (without timezone). Use `now()` for transaction start time, `clock_timestamp()` for current wall-clock time.
- **Booleans**: `BOOLEAN` with `NOT NULL` constraint unless tri-state values are required.
- **Enums**: `CREATE TYPE ... AS ENUM` for small, stable sets (e.g. US states, days of week). For business-logic-driven and evolving values (e.g. order statuses) → use TEXT (or INT) + CHECK or lookup table.
- **Arrays**: `TEXT[]`, `INTEGER[]`, etc. Use for ordered lists where you query elements. Index with **GIN** for containment (`@>`, `<@`) and overlap (`&&`) queries. Access: `arr[1]` (1-indexed), `arr[1:3]` (slicing). Good for tags, categories; avoid for relations—use junction tables instead. Literal syntax: `'{val1,val2}'` or `ARRAY[val1,val2]`.
- **Range types**: `daterange`, `numrange`, `tstzrange` for intervals. Support overlap (`&&`), containment (`@>`), operators. Index with **GiST**. Good for scheduling, versioning, numeric ranges. Pick a bounds scheme and use it consistently; prefer `[)` (inclusive/exclusive) by default.
- **Network types**: `INET` for IP addresses, `CIDR` for network ranges, `MACADDR` for MAC addresses. Support network operators (`<<`, `>>`, `&&`).
- **Geometric types**: `POINT`, `LINE`, `POLYGON`, `CIRCLE` for 2D spatial data. Index with **GiST**. Consider **PostGIS** for advanced spatial features.
- **Text search**: `TSVECTOR` for full-text search documents, `TSQUERY` for search queries. Index `tsvector` with **GIN**. Always specify language: `to_tsvector('english', col)` and `to_tsquery('english', 'query')`. Never use single-argument versions. This applies to both index expressions and queries.
- **Domain types**: `CREATE DOMAIN email AS TEXT CHECK (VALUE ~ '^[^@]+@[^@]+$')` for reusable custom types with validation. Enforces constraints across tables.
- **Composite types**: `CREATE TYPE address AS (street TEXT, city TEXT, zip TEXT)` for structured data within columns. Access with `(col).field` syntax.
- **JSONB**: preferred over JSON; index with **GIN**. Use only for optional/semi-structured attrs. ONLY use JSON if the original ordering of the contents MUST be preserved.
- **Vector types**: `vector` type by `pgvector` for vector similarity search for embeddings.

#### Do not use the following data types

- DO NOT use `timestamp` (without time zone); DO use `timestamptz` instead.
- DO NOT use `char(n)` or `varchar(n)`; DO use `text` instead.
- DO NOT use `money` type; DO use `numeric` instead.
- DO NOT use `timetz` type; DO use `timestamptz` instead.
- DO NOT use `timestamptz(0)` or any other precision specification; DO use `timestamptz` instead
- DO NOT use `serial` type; DO use `generated always as identity` instead.

### Table Types

- **Regular**: default; fully durable, logged.
- **TEMPORARY**: session-scoped, auto-dropped, not logged. Faster for scratch work.
- **UNLOGGED**: persistent but not crash-safe. Faster writes; good for caches/staging.

### Row-Level Security

Enable with `ALTER TABLE tbl ENABLE ROW LEVEL SECURITY`. Create policies: `CREATE POLICY user_access ON orders FOR SELECT TO app_users USING (user_id = current_user_id())`. Built-in user-based access control at the row level.

### Constraints

- **PK**: implicit UNIQUE + NOT NULL; creates a B-tree index.
- **FK**: specify `ON DELETE/UPDATE` action (`CASCADE`, `RESTRICT`, `SET NULL`, `SET DEFAULT`). Add explicit index on referencing column—speeds up joins and prevents locking issues on parent deletes/updates. Use `DEFERRABLE INITIALLY DEFERRED` for circular FK dependencies checked at transaction end.
- **UNIQUE**: creates a B-tree index; allows multiple NULLs unless `NULLS NOT DISTINCT` (PG15+). Standard behavior: `(1, NULL)` and `(1, NULL)` are allowed. With `NULLS NOT DISTINCT`: only one `(1, NULL)` allowed. Prefer `NULLS NOT DISTINCT` unless you specifically need duplicate NULLs.
- **CHECK**: row-local constraints; NULL values pass the check (three-valued logic). Example: `CHECK (price > 0)` allows NULL prices. Combine with `NOT NULL` to enforce: `price NUMERIC NOT NULL CHECK (price > 0)`.
- **EXCLUDE**: prevents overlapping values using operators. `EXCLUDE USING gist (room_id WITH =, booking_period WITH &&)` prevents double-booking rooms. Requires appropriate index type (often GiST).

### Indexing

- **B-tree**: default for equality/range queries (`=`, `<`, `>`, `BETWEEN`, `ORDER BY`)
- **Composite**: order matters—index used if equality on leftmost prefix (`WHERE a = ? AND b > ?` uses index on `(a,b)`, but `WHERE b = ?` does not). Put most selective/frequently filtered columns first.
- **Covering**: `CREATE INDEX ON tbl (id) INCLUDE (name, email)` - includes non-key columns for index-only scans without visiting table.
- **Partial**: for hot subsets (`WHERE status = 'active'` → `CREATE INDEX ON tbl (user_id) WHERE status = 'active'`). Any query with `status = 'active'` can use this index.
- **Expression**: for computed search keys (`CREATE INDEX ON tbl (LOWER(email))`). Expression must match exactly in WHERE clause: `WHERE LOWER(email) = 'user@example.com'`.
- **GIN**: JSONB containment/existence, arrays (`@>`, `?`), full-text search (`@@`)
- **GiST**: ranges, geometry, exclusion constraints
- **BRIN**: very large, naturally ordered data (time-series)—minimal storage overhead. Effective when row order on disk correlates with indexed column (insertion order or after `CLUSTER`).

### Partitioning

- Use for very large tables (>100M rows) where queries consistently filter on partition key (often time/date).
- Alternate use: use for tables where data maintenance tasks dictates e.g. data pruned or bulk replaced periodically
- **RANGE**: common for time-series (`PARTITION BY RANGE (created_at)`). Create partitions: `CREATE TABLE logs_2024_01 PARTITION OF logs FOR VALUES FROM ('2024-01-01') TO ('2024-02-01')`. **TimescaleDB** automates time-based or ID-based partitioning with retention policies and compression.
- **LIST**: for discrete values (`PARTITION BY LIST (region)`). Example: `FOR VALUES IN ('us-east', 'us-west')`.
- **HASH**: for even distribution when no natural key (`PARTITION BY HASH (user_id)`). Creates N partitions with modulus.
- **Constraint exclusion**: requires `CHECK` constraints on partitions for query planner to prune. Auto-created for declarative partitioning (PG10+).
- Prefer declarative partitioning or hypertables. Do NOT use table inheritance.
- **Limitations**: no global UNIQUE constraints—include partition key in PK/UNIQUE. FKs from partitioned tables not supported; use triggers.

### Special Considerations

#### Update-Heavy Tables

- **Separate hot/cold columns**—put frequently updated columns in separate table to minimize bloat.
- **Use `fillfactor=90`** to leave space for HOT updates that avoid index maintenance.
- **Avoid updating indexed columns**—prevents beneficial HOT updates.
- **Partition by update patterns**—separate frequently updated rows in a different partition from stable data.

#### Insert-Heavy Workloads

- **Minimize indexes**—only create what you query; every index slows inserts.
- **Use `COPY` or multi-row `INSERT`** instead of single-row inserts.
- **UNLOGGED tables** for rebuildable staging data—much faster writes.
- **Defer index creation** for bulk loads—>drop index, load data, recreate indexes.
- **Partition by time/hash** to distribute load. **TimescaleDB** automates partitioning and compression of insert-heavy data.
- **Use a natural key for primary key** such as a (timestamp, device_id) if enforcing global uniqueness is important many insert-heavy tables don't need a primary key at all.
- If you do need a surrogate key, **Prefer `BIGINT GENERATED ALWAYS AS IDENTITY` over `UUID`**.

#### Upsert-Friendly Design

- **Requires UNIQUE index** on conflict target columns—`ON CONFLICT (col1, col2)` needs exact matching unique index (partial indexes don't work).
- **Use `EXCLUDED.column`** to reference would-be-inserted values; only update columns that actually changed to reduce write overhead.
- **`DO NOTHING` faster** than `DO UPDATE` when no actual update needed.

#### Safe Schema Evolution

- **Transactional DDL**: most DDL operations can run in transactions and be rolled back—`BEGIN; ALTER TABLE...; ROLLBACK;` for safe testing.
- **Concurrent index creation**: `CREATE INDEX CONCURRENTLY` avoids blocking writes but can't run in transactions.
- **Volatile defaults cause rewrites**: adding `NOT NULL` columns with volatile defaults (e.g., `now()`, `gen_random_uuid()`) rewrites entire table. Non-volatile defaults are fast.
- **Drop constraints before columns**: `ALTER TABLE DROP CONSTRAINT` then `DROP COLUMN` to avoid dependency issues.
- **Function signature changes**: `CREATE OR REPLACE` with different arguments creates overloads, not replacements. DROP old version if no overload desired.

### Generated Columns

- `... GENERATED ALWAYS AS (<expr>) STORED` for computed, indexable fields. PG18+ adds `VIRTUAL` columns (computed on read, not stored).

### Extensions

- **`pgcrypto`**: `crypt()` for password hashing.
- **`uuid-ossp`**: alternative UUID functions; prefer `pgcrypto` for new projects.
- **`pg_trgm`**: fuzzy text search with `%` operator, `similarity()` function. Index with GIN for `LIKE '%pattern%'` acceleration.
- **`citext`**: case-insensitive text type. Prefer expression indexes on `LOWER(col)` unless you need case-insensitive constraints.
- **`btree_gin`/`btree_gist`**: enable mixed-type indexes (e.g., GIN index on both JSONB and text columns).
- **`hstore`**: key-value pairs; mostly superseded by JSONB but useful for simple string mappings.
- **`timescaledb`**: essential for time-series—automated partitioning, retention, compression, continuous aggregates. Self-hosted and on Tiger Cloud.
- **`postgis`**: comprehensive geospatial support beyond basic geometric types—essential for location-based applications.
- **`pgvector`**: vector similarity search for embeddings.
- **`pgaudit`**: audit logging for all database activity.

### JSONB Guidance

- Prefer `JSONB` with **GIN** index.
- Default: `CREATE INDEX ON tbl USING GIN (jsonb_col);` → accelerates:
  - **Containment** `jsonb_col @> '{"k":"v"}'`
  - **Key existence** `jsonb_col ? 'k'`, **any/all keys** `?\|`, `?&`
  - **Path containment** on nested docs
  - **Disjunction** `jsonb_col @> ANY(ARRAY['{"status":"active"}', '{"status":"pending"}'])`
- Heavy `@>` workloads: consider opclass `jsonb_path_ops` for smaller/faster containment-only indexes:
  - `CREATE INDEX ON tbl USING GIN (jsonb_col jsonb_path_ops);`
  - **Trade-off**: loses support for key existence (`?`, `?|`, `?&`) queries—only supports containment (`@>`)
- Equality/range on a specific scalar field: extract and index with B-tree (generated column or expression):
  - `ALTER TABLE tbl ADD COLUMN price INT GENERATED ALWAYS AS ((jsonb_col->>'price')::INT) STORED;`
  - `CREATE INDEX ON tbl (price);`
  - Prefer queries like `WHERE price BETWEEN 100 AND 500` (uses B-tree) over `WHERE (jsonb_col->>'price')::INT BETWEEN 100 AND 500` without index.
- Arrays inside JSONB: use GIN + `@>` for containment (e.g., tags). Consider `jsonb_path_ops` if only doing containment.
- Keep core relations in tables; use JSONB for optional/variable attributes.
- Use constraints to limit allowed JSONB values in a column e.g. `config JSONB NOT NULL CHECK(jsonb_typeof(config) = 'object')`

### Examples

#### Users

```sql
CREATE TABLE users (
  user_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON users (LOWER(email));
CREATE INDEX ON users (created_at);
```

#### Orders

```sql
CREATE TABLE orders (
  order_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','CANCELED')),
  total NUMERIC(10,2) NOT NULL CHECK (total > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON orders (user_id);
CREATE INDEX ON orders (created_at);
```

#### JSONB

```sql
CREATE TABLE profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(user_id),
  attrs JSONB NOT NULL DEFAULT '{}',
  theme TEXT GENERATED ALWAYS AS (attrs->>'theme') STORED
);
CREATE INDEX profiles_attrs_gin ON profiles USING GIN (attrs);
```
