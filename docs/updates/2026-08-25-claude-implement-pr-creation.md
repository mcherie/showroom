# Update: Make Auto-Implement Actually Open the Pull Request

**Date:** August 25, 2026 (implement model changed to Sonnet September 15, 2026)
**Affects:** `.github/workflows/claude-implement.yml`, `.github/workflows/claude-code-review.yml`
**Skip if:** your project doesn't use the Claude Auto-Implement workflow. The model-alias and turn-cap parts still apply if you use the review workflow.

## Why

On `rangle/agentic-rangleio`, the auto-implement workflow ran on issue #245, implemented the fix correctly, committed, pushed its branch, and stopped. No pull request. A human opened it three hours later by clicking the prefilled "Create PR" link in the tracking comment. The run reported `success`.

That project had added `track_progress: true` to its implement workflow. That input forces tag mode, whose built-in contract is commit, push, and surface a compare link. Claude treated the link as the finish line. The prompt's closing instruction ("after creating the PR, use `gh issue comment` to leave a comment") could not correct it, because tag mode's own system prompt lists "Post multiple comments (you only update your initial comment)" under what Claude cannot do. The one instruction that would have forced the PR was unreachable.

This update adopts tag mode here too, deliberately, and guards the trap rather than avoiding it. The alternative was agent mode, where the run posts its own `gh issue comment` and no compare link exists. Agent mode has no trap of this kind, but it also has no tracking comment, so a failed `gh pr create` leaves a pushed branch and no trace anywhere. One sticky comment that updates in place beats a fresh comment per run, and the tradeoff is worth taking as long as the prompt closes the hole.

Closing it takes one sentence: the prompt now states that a "Create PR" link in the tracking comment does not count as opening a pull request. That is the exact belief the failing run acted on. Progress and failures go into the tracking comment, and `Bash(gh issue comment:*)` is no longer granted, so the unreachable instruction cannot creep back in by habit.

Two things made the failure hard to diagnose, and both apply to any project running these workflows:

**Command substitution fails the Bash allowlist.** The natural way to write a PR body is `gh pr create --body "$(cat <<'EOF' ... EOF)"`. An allowlist entry of `Bash(gh pr create:*)` matches on command prefix, and a substitution makes the call fail its permission check. The fix is `--body-file`, and the prompt now says so with the reason attached, so a future run doesn't reinvent the heredoc.

**Denials were invisible.** The run logged `permission_denials_count: 4` with no way to see which calls they were, because `show_full_output` was not set. Some were `pnpm` scripts that the allowlist never covered. Whether `gh pr create` was among them is still unknown, and that is the point.

## What Changed

### `claude-implement.yml`

1. **PR creation is the explicit terminal step.** Step 8 stops at "Push the branch," and a closing block gives the exact invocation:

   ```
   gh pr create --base main --head <your-branch> --title "<title>" --body-file <path>
   ```

   It requires a `Fixes #<n>` reference, a `gh pr view` confirmation, and an explicit report of the command and its error if creation fails. It states that stopping at the pushed branch is not acceptable, and that a "Create PR" link does not count as opening one.

2. **`track_progress: true`, and `Bash(gh issue comment:*)` removed.** One sticky comment on the issue that updates in place, rather than a separate comment posted at the end. The removed grant is what made the old closing instruction unreachable in tag mode. With progress reporting going through the tracking comment, nothing needs it.

3. **`--body-file`, never `$(...)`.** With the reason in the prompt.

4. **`show_full_output: "true"`.** Denied tool calls become readable. Note the security tradeoff: full SDK output lands in the run log. Public repositories should weigh that before adopting this line.

5. **`--max-turns 100` and `timeout-minutes: 30`.** The review workflow has had a turn cap since U18. Implement had neither. U18's warning applies unchanged: the action has no implicit cap, so without these only the job's default six-hour limit stops a runaway. For scale, the rangleio run used 19 turns and $0.78.

6. **`Bash(gh pr view:*)`** added so the confirmation step can run.

7. **`--model sonnet`.** Implement runs on the same alias as review. Opus costs more per run, and Sonnet already finishes issue-sized work: Iron Spector's implement workflow ran on Sonnet, and each of its eight most recent runs ended in a bot-authored pull request. A project that wants Opus for implement can keep it, and should declare it as a deviation in its manifest.

### `claude-code-review.yml`

8. **`--model claude-sonnet-4-6` becomes `--model sonnet`.** This reverses U18's "explicit IDs, not aliases" guidance. See below.

## The Alias Decision, and What It Costs You

U18 pinned an explicit model ID so that upgrades would arrive as reviewable commits, written after a May 2026 cost spike where the action silently defaulted to Opus with a 1M context. That reasoning still holds. The counterweight is that a pinned ID does not move: `claude-sonnet-4-6` was a generation behind current by August 2026, and nothing in the repository was going to point that out.

The choice here is the alias, in both workflows, so review and implement are consistent and both stay current without maintenance. Be clear about what you are accepting: a new Sonnet generation, and its pricing, arrives with no commit to review.

Projects that need cost predictability more than currency should keep an explicit ID. That is a legitimate divergence from the template, not a gap. If you do pin, pin the current generation rather than inheriting a stale one, and put a calendar reminder against it.

## Verification

After the next run of each workflow:

```bash
gh run list --workflow=claude-implement.yml --limit 1
gh run view <run-id> --log | grep '"model"\|permission_denials'
```

Then confirm the run opened a pull request rather than leaving a branch:

```bash
gh pr list --state all --head <the-branch-it-pushed>
```

Check the PR's author. If it is a person rather than the bot, the workflow still isn't finishing the job: someone clicked a link.

Also confirm one sticky `claude[bot]` comment on the issue rather than several. If the job succeeded and no comment appeared at all, `track_progress: true` or `issues: write` is missing.
