# Setting Up GitHub Repository Rulesets

GitHub rulesets enforce branch protection policies (e.g., requiring PR approvals before merging to `main`). This recipe covers creating and managing rulesets via the GitHub CLI API. Rulesets are the recommended replacement for the older branch protection API.

## Quick Start (TL;DR)

```bash
# Require 1 PR approval on main, allow admins to bypass
gh api repos/{owner}/{repo}/rulesets \
  --method POST \
  --input - <<'EOF'
{
  "name": "require-pr-approval",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": {
      "include": ["refs/heads/main"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "pull_request",
      "parameters": {
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_approving_review_count": 1,
        "required_review_thread_resolution": false
      }
    }
  ],
  "bypass_actors": [
    {
      "actor_type": "RepositoryRole",
      "actor_id": 5,
      "bypass_mode": "always"
    }
  ]
}
EOF
```

Replace `{owner}/{repo}` with your GitHub org and repo name.

---

## Pull Request Rule Parameters

All parameters are **required** when creating a `pull_request` rule — omitting any causes a 422 error.

| Parameter | Type | Description |
|-----------|------|-------------|
| `required_approving_review_count` | int (0–10) | Number of approvals needed before merge |
| `dismiss_stale_reviews_on_push` | bool | Reset approvals when new commits are pushed |
| `require_code_owner_review` | bool | Require review from code owners (needs a `CODEOWNERS` file) |
| `require_last_push_approval` | bool | The last pusher cannot also be the approver |
| `required_review_thread_resolution` | bool | All review threads must be resolved before merge |

Optional: `allowed_merge_methods` (array of `"merge"`, `"squash"`, `"rebase"`) defaults to all three.

## Bypass Actors

The `bypass_actors` array controls who can skip the rules.

| `actor_type` | `actor_id` | Meaning |
|--------------|------------|---------|
| `RepositoryRole` | `5` | Admin |
| `RepositoryRole` | `1` | Maintain |
| `RepositoryRole` | `2` | Write |
| `OrganizationAdmin` | `1` | Org admins |
| `Team` | `{team_id}` | A specific team (use the numeric team ID) |
| `Integration` | `{app_id}` | A GitHub App |

`bypass_mode` is either `"always"` or `"pull_requests_only"`.

## Managing Rulesets

```bash
# List all rulesets
gh api repos/{owner}/{repo}/rulesets

# Get a specific ruleset
gh api repos/{owner}/{repo}/rulesets/{ruleset_id}

# Update a ruleset (requires the full ruleset body)
gh api repos/{owner}/{repo}/rulesets/{ruleset_id} --method PUT --input - <<'EOF'
{ ...full ruleset body... }
EOF

# Delete a ruleset
gh api repos/{owner}/{repo}/rulesets/{ruleset_id} --method DELETE
```

## Gotchas

- **Use `--input -` with a heredoc** for JSON bodies. The `--field` flag stringifies nested JSON objects, which the API rejects.
- **Branch refs need the full prefix**: `refs/heads/main`, not just `main`.
- **Rulesets vs branch protection**: Both APIs still work, but rulesets are GitHub's recommended approach going forward.
