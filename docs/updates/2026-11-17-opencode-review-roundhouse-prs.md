# Update: OpenCode Review for Roundhouse PRs

**Date:** November 17, 2026
**Affects:** `.github/workflows/opencode-review.yml` (modified), `opencode.json` (optional edit)
**Requires:** The OpenCode review from `2026-05-27-opencode-openrouter-review.md`, and Roundhouse opening PRs on the repo
**Skip if:** You don't run the OpenCode review, or Roundhouse does not open PRs on your repo.

## Why

Roundhouse opens PRs as a GitHub App (`rangle-roundhouse[bot]`), and the OpenCode review cannot review them through the action. The action checks that the PR author has `write` or `admin` on the repo before it does anything else. GitHub's collaborator-permission API answers `none` for every bot, including an App installed with write access, so the run dies with `User rangle-roundhouse[bot] does not have write permissions`. The action has no input that allowlists a bot.

The result is that the PRs with the least human attention get no review. With the workflow as first published, each Roundhouse PR shows a failed OpenCode Review run. A project that added a `user.type != 'Bot'` condition to avoid that gets a skipped run instead.

This update reviews Roundhouse PRs by calling the `opencode` CLI directly, which has no permission check. Human PRs and `@review` comments keep using the action. Both paths share one prompt and one model.

Validated on a private Rangle project: the first Roundhouse PR opened after the change received its review comment.

## What Changes in the Workflow

Five edits to `.github/workflows/opencode-review.yml`. The snippets show only the lines that change, so keep your own prompt, model and other steps.

**1. Let Roundhouse through the job condition, and keep other bots out.**

```yaml
jobs:
  opencode-review:
    # The action rejects every bot author, so bot PRs are skipped. Roundhouse
    # is let through and reviewed by the direct steps below. Bot comments are
    # excluded so a review quoting "@review" cannot re-trigger the workflow.
    if: |
      (github.event_name == 'pull_request' &&
        (github.event.pull_request.user.type != 'Bot' ||
          github.event.pull_request.user.login == 'rangle-roundhouse[bot]')) ||
      (github.event_name == 'issue_comment' &&
        github.event.issue.pull_request &&
        github.event.comment.user.type != 'Bot' &&
        contains(github.event.comment.body, '@review'))
```

Dependabot and any other bot stay skipped, which reports a neutral check instead of a red one.

**2. Add job-level `env`.**

```yaml
    runs-on: ubuntu-latest
    env:
      OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
      # 'true' for a bot-authored PR that passed the job condition.
      BOT_PR: ${{ github.event.pull_request.user.type == 'Bot' }}
      REVIEW_MODEL: openrouter/moonshotai/kimi-k2.6
```

Set `REVIEW_MODEL` to the slug your workflow already uses. `OPENROUTER_API_KEY` moves here from the action step's `env` so the direct step sees it too. If you adopted the context7 enhancement, move `CONTEXT7_API_KEY` to the job level as well.

**3. Skip the action on bot PRs, and read the model from the env var.**

```yaml
      - name: Run OpenCode Review
        id: opencode
        if: env.BOT_PR != 'true'
        uses: anomalyco/opencode/github@latest
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          use_github_token: true
          model: ${{ env.REVIEW_MODEL }}
```

On an `issue_comment` event there is no `pull_request` in the payload, so `BOT_PR` is `false` and a human's `@review` on a Roundhouse PR still goes through the action.

**4. Anchor the prompt** so the direct step can reuse it. Only the first line of the `prompt:` input changes:

```yaml
          prompt: &review_prompt |
            You are a senior engineer reviewing a pull request. ...
```

**5. Add the two direct steps** after the action step.

```yaml
      # Bot PRs: the same review without the action, whose permission check
      # rejects every bot author.
      - name: Install opencode for a bot PR
        if: env.BOT_PR == 'true'
        run: |
          curl -fsSL https://opencode.ai/install | bash
          echo "$HOME/.opencode/bin" >> "$GITHUB_PATH"

      # `--format json` because the default output prints every text part,
      # including what the model says between tool calls. The review is the last
      # text part, which is also what the action posts.
      - name: Run OpenCode Review for a bot PR
        if: env.BOT_PR == 'true'
        timeout-minutes: 30
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          PR_NUMBER: ${{ github.event.pull_request.number }}
          RUN_PATH: /${{ github.repository }}/actions/runs/${{ github.run_id }}
          PROMPT: *review_prompt
        run: |
          # stdin is redirected because `opencode run` reads piped input to the end.
          opencode run --model "$REVIEW_MODEL" --format json "$PROMPT" < /dev/null > "$RUNNER_TEMP/opencode-events.jsonl"
          review=$(jq -rRn '[inputs | fromjson? | select(.type == "text")] | last | .part.text // ""' "$RUNNER_TEMP/opencode-events.jsonl")
          if [ -z "${review//[[:space:]]/}" ]; then
            echo "::error::OpenCode Review ran but produced no review text for PR #$PR_NUMBER."
            exit 1
          fi
          printf '%s\n\n[github run](%s)\n' "$review" "$RUN_PATH" > "$RUNNER_TEMP/opencode-review.md"
          gh pr comment "$PR_NUMBER" --body-file "$RUNNER_TEMP/opencode-review.md"
```

The checkout step needs no change. On a `pull_request` event it checks out the PR merged into the base branch, so the model reads the PR's code from the working directory.

## Make the Prompt Fetch Its Own Diff

The action appends the PR title, description, comments and changed files to your prompt. The direct path sends the prompt alone, so the prompt has to tell the model how to get the changeset. Add this near the top of the prompt, where it serves both paths:

```
FIRST, get the changeset. List the changed files:

    gh pr diff ${{ github.event.pull_request.number || github.event.issue.number }} --name-only

Then fetch the patch for the paths that matter, skipping lockfiles,
generated files and binaries:

    gh pr diff <number> -- <path> <path> ...

The PR's code is checked out in your working directory. Read from there
for surrounding context.
```

The `${{ }}` expression is evaluated in both places the anchor is used, so each path gets the right PR number.

Also change the prompt's output instruction if it asks for inline comments. The direct path posts the model's final message as one PR comment, so the prompt should ask for a single finished review that anchors each issue to a `path/to/file.ts:123` reference.

## Tool Permissions

`opencode run` rejects any tool call it would have to ask permission for, and this path was validated with the permissions stated in `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [".claude/rules/*.md"],
  "small_model": "openrouter/moonshotai/kimi-k2.6",
  "permission": {
    "read": "allow",
    "glob": "allow",
    "grep": "allow",
    "list": "allow",
    "bash": "allow",
    "webfetch": "allow",
    "edit": "deny",
    "external_directory": "deny"
  }
}
```

`bash: allow` is what lets the model run `gh pr diff`. `edit: deny` keeps a review from modifying files. The direct path never commits or pushes, and the job's `contents: read` permission would refuse a push anyway.

## Adopting Into an Existing Project

1. Confirm the bot login Roundhouse uses on your repo. On a Roundhouse PR, `gh pr view <number> --json author` prints `app/rangle-roundhouse`, which appears in the event payload as `rangle-roundhouse[bot]`. Use your own value in edit 1 if it differs.
2. Apply the five workflow edits above, in order.
3. Add the changeset instructions to the prompt and adjust its output instruction.
4. Add the `permission` block to `opencode.json`.
5. Run `actionlint .github/workflows/opencode-review.yml` if you have it. It passes on this shape, anchors included (checked on 1.7.12).
6. Open the change as a PR. Its own review run exercises the action path with the anchored prompt and `REVIEW_MODEL`.
7. After merge, wait for the next Roundhouse PR. A Roundhouse PR opened before the merge does not get a review, because the workflow only fires on `opened`. Comment `@review` on it to review it through the action as yourself.

## Gotchas

- **`opencode run` prints every text part.** Without `--format json`, stdout carries the model's remarks between tool calls along with the review, and all of it would be posted. The jq filter keeps the last text part.
- **Model errors look like an empty review.** If the model or the key is wrong, the events file holds no text part and the step fails with "produced no review text". Read the step log for the real error.
- **The CLI version floats.** The install script always installs the latest `opencode`, as the action's own install step does. If review behaviour or cost changes with no commit on your side, check the version in the job log.
- **Guards keyed on the action step.** If your workflow has a later step gated on `steps.opencode.outcome == 'success'`, it is skipped on bot PRs, because the action step is skipped. The direct step does its own empty-review check, so nothing is lost.
- **Session data is in the same place.** Both paths write to opencode's local store on the runner, so a cost-reporting step that reads it works for both.

## Verification

After the next Roundhouse PR opens:

```bash
gh run list --workflow=opencode-review.yml --limit 3
gh pr view <roundhouse-pr-number> --comments
```

- The run for the Roundhouse PR is `completed` / `success`, where it used to be `skipped` or `failure`.
- In the run, "Run OpenCode Review" is skipped and "Run OpenCode Review for a bot PR" succeeded.
- The PR has a `github-actions[bot]` comment ending in a `[github run]` link.
- A PR opened by a person still gets its review through "Run OpenCode Review".

## CLAUDE.md Update

No changes needed. This is CI configuration, and nothing in CLAUDE.md describes the review workflow.
