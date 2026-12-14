---
name: create-update
description: Use when documenting a template-level change as a self-contained update doc in docs/updates/. Triggers on "write an update", "create an update doc", "document this change", "add a changelog entry for the template", or after landing a change to tooling, config, CI, dependencies, or conventions that other projects built from this template should be able to adopt. Produces a dated file that contains everything needed to apply the change to a fresh or existing project, no original diff or PR required, plus the matching entry in docs/updates/_adoption-rubric.md that registers the update with the Feedback Hub fleet.
allowed-tools: Bash(git diff:*), Bash(git status:*), Bash(git log:*), Bash(git show:*), Bash(date:*), Bash(ls:*), Read, Write, Edit, Glob, Grep
---

# Create an Update Doc

Author a self-contained adoption guide in `docs/updates/` for a change made to this template.

## The one rule that matters: self-containment

Each file in `docs/updates/` is the complete, standalone record of one change. Someone holding **only that file**, on a project generated from this template months ago, must be able to apply the change end to end without ever seeing the original PR, diff, or commit.

That means: paste the actual config snippets and full new-file contents, give exact install/edit commands in order, and state version prerequisites. If a reader would have to go ask "what was in that commit?", the doc has failed. When in doubt, include the snippet.

## When to write one

Write an update when a change to the template should propagate to downstream projects: tooling (Biome, pnpm, TypeScript), CI/CD, dependencies, conventions, new shared utilities, hooks, or skills. A change purely internal to the demo app usually does not need one. If unsure, ask the user whether this is template-worthy.

## Step 1 — gather the truth from the change itself

Do not reconstruct the change from memory. Inspect it:

```!
git status --short
git diff --stat HEAD
```

Read the changed files and the diff to populate the doc accurately. Pull exact new-file contents and config snippets from the working tree, not from recollection. If the change is already committed, use `git show` / `git log` to find it.

## Step 2 — get the "why" from the user

The diff tells you *what* changed; it rarely tells you *why*. Ask the user (briefly) for the motivation, the problem it solves, and whether the change is mandatory or opt-in. Per this repo's docs philosophy, the doc leads with purpose and intent, not a line-by-line code tour.

## Step 3 — name the file

`docs/updates/YYYY-MM-DD-kebab-slug.md`

Use today's date (`date +%F`) and a short kebab-case slug describing the change (e.g. `2026-05-25-pnpm-release-cooldown.md`). Check `ls docs/updates/` to match the existing naming and avoid collisions.

## Step 4 — write the doc

Follow this skeleton. Every section in the **Core** group is expected; include **Optional** sections only when they carry real information. Omit a section rather than pad it.

````markdown
# Update: <Concise Descriptive Title>

**Date:** <Month DD, YYYY>
**Affects:** <comma-separated list of files created/modified>
**Requires:** <version prerequisites, e.g. Node 22+, pnpm 11>   <!-- omit if none -->
**Skip if:** <one line on who does not need this>               <!-- omit if universal -->

## Summary
<!-- Or "## Why". 2-4 sentences: the problem, the change, the intent. Purpose over mechanics. -->

## What <Was Added / The Change Looks Like>
<!-- The concrete change. Paste full new-file contents and exact config snippets.
     This is where self-containment lives: enough that a reader reproduces it without the PR. -->

## Adopting Into an Existing Project
<!-- Ordered, numbered migration for a project generated before this update.
     Exact commands: installs, file copies, config edits, in the order to run them.
     Call out failure modes a reader will actually hit and how to resolve them. -->

## Usage
<!-- How to use the new capability, with short code examples. Omit for pure config/CI changes. -->

## Verification
<!-- Exact commands to confirm it worked, plus what success looks like. -->
```bash
pnpm silent:type-check
pnpm silent:build
```

## AGENTS.md Update
<!-- State explicitly whether AGENTS.md needs editing and what to add, or "No changes needed" and why. -->
````

**Optional sections** (use when applicable): `## Gotchas` for sharp edges that bit you, a decision/behavior **table** (environment matrix, model options, when-to-use), `## Relationship to <X>` when it interacts with an existing feature, and caveats. The richer updates (`2026-05-27-opencode-openrouter-review.md`, `2026-05-25-pnpm-release-cooldown.md`) show these well; the leaner ones (`2026-02-15-react-compiler-lint-rule.md`) show that small changes stay small.

## Writing style

- **No em dashes (—).** Repo-wide rule for human prose. Use a period, colon, comma, or parentheses. En dashes in numeric ranges (`1–3 days`) are fine.
- Lead with purpose and intent; keep code to what a reader must copy.
- Clear and concise. Match the voice of existing files in `docs/updates/`.

## Step 5 — register it in the adoption rubric

Every update doc MUST land together with an entry in
`docs/updates/_adoption-rubric.md`. The Feedback Hub builds its update catalog
by pairing the directory listing against this rubric: a file with no rubric
entry syncs as an unclassified row (slug as its id, no tier), is excluded from
core counts and `behind`, and can never produce a recommendation for downstream
projects. The update effectively does not exist to the fleet until it is
registered.

Append a new entry at the bottom, continuing the U-number sequence:

```markdown
## U<next> — <Concise Title>  (<YYYY-MM-DD>) · <Core|Optional>
- <Concrete, checkable criterion: a file that exists, a config key present, a script wired.>
- <One bullet per thing an auditor should verify. Add "N/A if ..." when applicable.>
```

Format notes:
- The heading's em dash, date parens, and `·` tier separator are a parsed data
  format the hub matches on. The em dash is REQUIRED here and is the one
  sanctioned exception to the no-em-dash prose rule; do not "fix" it.
- Tier: **Core** for changes expected everywhere, **Optional** for opt-in.
- Criteria should be auditable from the repo alone (paths, keys, script names),
  mirroring the existing entries' style.

## Step 6 — final check

Before finishing, verify against the self-containment test:

- [ ] **Standalone:** could someone apply this with only this file, no PR access?
- [ ] **Accurate:** do the snippets match the actual working tree?
- [ ] **Ordered:** are adoption steps runnable top to bottom?
- [ ] **Verifiable:** is there a command that proves it worked?
- [ ] **Rubric:** does `_adoption-rubric.md` have a matching `U<next>` entry with a tier and checkable criteria?
- [ ] **AGENTS.md:** is the doc explicit about whether AGENTS.md changes?
- [ ] **Style:** no em dashes (except the rubric heading format), purpose-first.

If the change also warrants a AGENTS.md edit, make it (or confirm none is needed) so the doc and the live instructions stay in sync.
