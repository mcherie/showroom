# Update: TDD Skill Grants Exact Test Commands Only

**Date:** November 20, 2026
**Affects:** `.claude/skills/test-driven-development/SKILL.md` (frontmatter only)
**Skip if:** your project does not have the test-driven-development skill (2026-05-27 update).

## Why

A skill's `allowed-tools` pre-approves the listed tools while the skill is active, so they run without a permission prompt. It does not restrict the skill to those tools. Any other tool still works and goes through the normal permission check.

The TDD skill pre-approved `Bash(pnpm test:*)`. That is a prefix match, so it covered `pnpm test` with any arguments, not only the suite run. It also pre-approved `Write` and `Edit`, so while the skill was active an agent could change files without a prompt even when the session's permission mode asks before edits.

The skill now pre-approves only the read-only tools and the two exact commands that run the whole suite. Writing and editing still work, and they follow the session's permission mode like any other edit. The 2026-05-29 harness audit update scoped the skill's grant from bare `Bash` to the test runner. This update finishes that by removing the remaining wildcards.

| Tool | Before | After |
|---|---|---|
| `Read`, `Glob`, `Grep` | pre-approved | pre-approved |
| `Write`, `Edit` | pre-approved | allowed, follows the session's permission mode |
| `pnpm test`, `pnpm silent:test` | pre-approved | pre-approved |
| `pnpm test` with arguments, such as `pnpm test <file>` | pre-approved | allowed, needs a prompt unless the project allow list covers it |

## The Change

In `.claude/skills/test-driven-development/SKILL.md`, replace the `allowed-tools` line in the frontmatter.

Before (the template's line until this update; a fork that copied the 2026-05-29 harness audit update may also have `Bash(pnpm test *)`):

```yaml
allowed-tools: Read, Write, Edit, Glob, Grep, Bash(pnpm test), Bash(pnpm test:*), Bash(pnpm silent:test)
```

After:

```yaml
allowed-tools: Read, Glob, Grep, Bash(pnpm test), Bash(pnpm silent:test)
```

Use your project's own names for the two commands: the script that runs the whole unit suite, and its `silent:` wrapper. In the template they are `"test": "vitest run"` and `"silent:test": "./scripts/run-silent.sh 'Tests' 'pnpm test'"` in `package.json`. A monorepo names the package, for example `Bash(pnpm --filter <app> test)` and `Bash(pnpm --filter <app> silent:test)`.

## Adopting Into an Existing Project

1. Open `.claude/skills/test-driven-development/SKILL.md` and replace the `allowed-tools` line with the "After" line.
2. Check the two command names against `package.json`. If your scripts have other names, use those.
3. Decide whether single-file runs should prompt. The skill's RED step runs `pnpm test path/to/test.test.ts`, which the new grant does not cover. The template's `.claude/settings.json` allows `Bash(pnpm test:*)` project-wide, so in the template that command still runs without a prompt. If your allow list has no such entry, the agent asks once per new command. To allow it, add `Bash(pnpm test:*)` to `.claude/settings.json` for the whole team, or to `.claude/settings.local.json` for yourself.

## Verification

```bash
grep -n "^allowed-tools" .claude/skills/test-driven-development/SKILL.md
grep -n "^allowed-tools" .claude/skills/test-driven-development/SKILL.md | grep -E '\*|Write|Edit'
```

The first command prints the "After" line. The second prints nothing.

## CLAUDE.md Update

No changes needed. The grant lives in the skill's frontmatter, and `CLAUDE.md` does not describe it.
