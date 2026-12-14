# Setting Up Forgejo Branch Protection

Forgejo (and Gitea, which shares the API) enforces branch rules through its branch protection API: PR-only changes, required status checks, and required approvals on `main`. This recipe covers creating and managing those rules with `curl`. GitHub's `gh` CLI does not speak this API, and the `tea` CLI has no branch protection commands, so the REST API is the tool. Field behavior here was verified against a live Forgejo 14.0.4 instance (Gitea 1.22 API).

## Quick Start (TL;DR)

```bash
export FORGEJO_URL=https://git.example.com
export FORGEJO_TOKEN=<personal access token>

# Block direct pushes for everyone except one maintainer, require the CI
# status check, and require one approval on main. Repo admins bypass all of
# this unless you add "apply_to_admins": true (read Gotchas before you do).
curl -sS -X POST \
  -H "Authorization: token $FORGEJO_TOKEN" \
  -H "Content-Type: application/json" \
  "$FORGEJO_URL/api/v1/repos/{owner}/{repo}/branch_protections" \
  -d '{
    "branch_name": "main",
    "rule_name": "main",
    "enable_push": true,
    "enable_push_whitelist": true,
    "push_whitelist_usernames": ["your-username"],
    "enable_status_check": true,
    "status_check_contexts": ["CI / Test & Lint (pull_request)"],
    "required_approvals": 1
  }'
```

Replace `{owner}/{repo}`, the username, and the status context. The context shown is an example from another repo, not a value to keep; read your own strings first (next section). A `201` response echoes the created rule.

## Authentication

Mint a personal access token at `$FORGEJO_URL/user/settings/applications` with the `write:repository` scope. The token's owner must also hold admin permission on the repository; the scope alone does not open these endpoints, and either gap surfaces as the same bare `403`. Instances running with `REQUIRE_SIGNIN_VIEW` enabled refuse every API call without a token, including reads.

## Finding Your Status Check Context Names

Required status checks match on the context strings workflows report. Forgejo Actions reports contexts as `<workflow name> / <job name> (<event>)`, so the same job appears as two different contexts on pushes and PRs. Read them off a recent PR head commit:

```bash
curl -sS -H "Authorization: token $FORGEJO_TOKEN" \
  "$FORGEJO_URL/api/v1/repos/{owner}/{repo}/commits/{sha}/statuses" \
  | jq -r '.[].context' | sort -u
```

Require the `(pull_request)` variant, since that is what runs on the merge candidate. For a workflow named `CI` with a job named `Test & Lint`, the context is `CI / Test & Lint (pull_request)`. Entries are treated as glob patterns (Gitea 1.21 renamed the setting to "status check patterns"), so `CI / *` also works; an entry without wildcards must match exactly, and an entry that matches nothing blocks merge until a matching context reports.

## Rule Fields

All fields are optional on create; anything omitted takes the value shown by a GET afterwards. The ones that matter:

| Field | Type | Meaning |
|-------|------|---------|
| `rule_name` | string | Names the rule and selects branches; supports globs like `release/*`. `branch_name` is the legacy equivalent, kept in the response |
| `enable_push` | bool | `false` blocks every direct push; `true` allows pushes, subject to the whitelist below |
| `enable_push_whitelist` | bool | With `enable_push: true`, restricts direct pushes to the listed users/teams. Everyone else must open a PR |
| `push_whitelist_usernames` | string[] | The users who may still push directly |
| `enable_merge_whitelist` | bool | Restricts who may press the merge button (`merge_whitelist_usernames`) |
| `enable_status_check` | bool | Blocks merge until every listed context reports success on the PR head |
| `status_check_contexts` | string[] | Exact context strings or glob patterns |
| `required_approvals` | int | Approvals needed before merge. Approvals count from anyone with write access unless `enable_approvals_whitelist` narrows it |
| `dismiss_stale_approvals` | bool | New pushes reset existing approvals |
| `block_on_rejected_reviews` | bool | An outstanding "request changes" review blocks merge |
| `block_on_outdated_branch` | bool | The PR must be up to date with the target branch |
| `require_signed_commits` | bool | Every commit must carry a valid GPG/SSH signature |
| `protected_file_patterns` | string | Semicolon-separated globs no push or PR may touch |
| `apply_to_admins` | bool | Whether the rule also binds repository admins. Defaults to `false`, which means admins bypass everything above |

One API quirk: the approvals whitelist field is `approvals_whitelist_username` (singular) in requests and responses alike, unlike its plural siblings `push_whitelist_usernames` and `merge_whitelist_usernames`. Related trap: this API ignores unknown fields silently, so a request using the plural spelling returns `200` and changes nothing. After any write, GET the rule back and check the field actually took.

## Managing Rules

Rules are addressed by `rule_name`:

```bash
# List all rules
curl -sS -H "Authorization: token $FORGEJO_TOKEN" \
  "$FORGEJO_URL/api/v1/repos/{owner}/{repo}/branch_protections"

# Get one
curl -sS -H "Authorization: token $FORGEJO_TOKEN" \
  "$FORGEJO_URL/api/v1/repos/{owner}/{repo}/branch_protections/main"

# Update (PATCH with only the fields to change)
curl -sS -X PATCH \
  -H "Authorization: token $FORGEJO_TOKEN" \
  -H "Content-Type: application/json" \
  "$FORGEJO_URL/api/v1/repos/{owner}/{repo}/branch_protections/main" \
  -d '{"apply_to_admins": true}'

# Delete
curl -sS -X DELETE -H "Authorization: token $FORGEJO_TOKEN" \
  "$FORGEJO_URL/api/v1/repos/{owner}/{repo}/branch_protections/main"
```

## Gotchas

- **Admins bypass by default.** With `apply_to_admins: false`, repository admins can push and merge regardless of every other setting. On a solo repo that is usually what you want (see the next point); on a team repo, set it to `true`.
- **Self-approval never counts.** Forgejo ignores a PR author approving their own PR. `required_approvals: 1` plus `apply_to_admins: true` therefore deadlocks a solo maintainer's own PRs; keep the admin bypass, lower approvals to 0, or add a second reviewing account.
- **Path-filtered workflows starve required checks.** A workflow with `paths-ignore` (say, for `docs/**` and `*.md`) reports no status on a docs-only PR, so a required check from that workflow can never be satisfied there. Drop the path filter or add a trivial job that always runs.
- **Require the `(pull_request)` context, not `(push)`.** Both appear in status listings; only the PR one gates merges.
- **`enable_push: false` blocks the whitelist too.** To allow a short list of direct pushers, you need `enable_push: true` with the whitelist enabled, not `enable_push: false`.
