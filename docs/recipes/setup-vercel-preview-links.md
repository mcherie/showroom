# Client Shareable Preview Links on Vercel Deployments

Post a client-shareable preview link to a pull request every time it deploys. When a Vercel project has Deployment Protection enabled, the generated `.vercel.app` URL prompts visitors for a Vercel login, so it cannot be handed to a client or stakeholder. This recipe mints a Shareable Link that bypasses protection and keeps a single sticky comment on the PR pointing at the latest preview.

It is the sharing counterpart to [Playwright E2E on Vercel Preview Deployments](./setup-playwright-vercel-e2e.md): both are triggered by the same Vercel deployment event and can run side by side.

## How It Works

```
Push → Vercel builds preview → fires repository_dispatch → GitHub Actions mints a
Shareable Link and upserts a sticky PR comment with the bypass URL
```

Vercel sends a `vercel.deployment.success` event to GitHub with the deployment id, preview URL, environment, and git ref. A workflow picks it up, resolves the open PR for that commit, calls the Vercel REST API to generate a Shareable Link for the deployment, and posts (or updates) one comment on the PR.

The link looks like `https://<preview-host>/?_vercel_share=<secret>`. The first visit responds with a redirect that sets a `_vercel_jwt` bypass cookie, so the whole app is browsable for that visitor without a Vercel account. This is the same mechanism as the dashboard "Share" button, generated programmatically.

> **When Deployment Protection is off:** previews are already public, so you do not need this. Post `https://${{ github.event.client_payload.url }}` directly instead.

## Prerequisites

- Vercel project connected to your GitHub repo (Project → Settings → Git). This is what makes Vercel fire the `repository_dispatch` events; see the [E2E recipe](./setup-playwright-vercel-e2e.md) for the same wiring.
- Deployment Protection enabled (Project → Settings → Deployment Protection).
- A Vercel access token with the Shareable Links / Protection Bypass permission, plus your Vercel team id.

## Setup

### 1. GitHub Actions Workflow

```yaml
# .github/workflows/preview-link.yml
name: Preview Link

# Triggered by Vercel after a successful preview deployment — the same event
# the E2E workflow listens to. Both can run independently off one dispatch.
on:
  repository_dispatch:
    types:
      - "vercel.deployment.success"

concurrency:
  group: preview-link-${{ github.event.client_payload.git.sha }}
  cancel-in-progress: true

jobs:
  preview-link:
    name: Post shareable preview link
    # Only preview deployments get a client link; production deploys are skipped.
    if: github.event.client_payload.environment == 'preview'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      issues: write
    steps:
      - name: Checkout
        uses: actions/checkout@v4
        with:
          fetch-depth: 1

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Post shareable preview link
        run: node .github/scripts/post-preview-link.mjs
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITHUB_REPOSITORY: ${{ github.repository }}
          RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
          # From the Vercel deployment-success payload.
          DEPLOYMENT_ID: ${{ github.event.client_payload.id }}
          DEPLOYMENT_URL: ${{ github.event.client_payload.url }}
          COMMIT_SHA: ${{ github.event.client_payload.git.sha }}
          GIT_REF: ${{ github.event.client_payload.git.ref }}
          # Vercel REST credentials (add as repo secrets, step 3).
          VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}
          VERCEL_TEAM_ID: ${{ secrets.VERCEL_TEAM_ID }}
          # Optional: link lifetime in seconds. Unset = 30 days; 0 = never expires.
          VERCEL_SHARE_LINK_TTL: ${{ vars.VERCEL_SHARE_LINK_TTL }}
```

The workflow:
- Triggers only on Vercel's `repository_dispatch`, gated to `environment == 'preview'`.
- Runs a dependency-free Node script (no build step, no extra packages).
- Uses the default `GITHUB_TOKEN` to comment; `pull-requests: write` and `issues: write` are required.

### 2. The Script

Plain ESM, run by Node. It resolves the PR from the commit, mints the Shareable Link, and upserts a sticky comment keyed by a hidden HTML marker so each deploy refreshes one comment instead of stacking new ones.

```javascript
// .github/scripts/post-preview-link.mjs
/**
 * Posts (or updates) a sticky PR comment with a client-shareable preview link.
 *
 * Runs from the `preview-link` workflow after Vercel reports a successful
 * preview deployment. It mints a Shareable Link that bypasses Deployment
 * Protection via the Vercel REST API (so external stakeholders can open the
 * preview without a Vercel login), then upserts a single marker comment on the
 * deployment's open PR. No-ops when the deploy has no open PR (e.g. main).
 *
 * Plain ESM, no dependencies: run with `node` (global fetch, Node 18+).
 * Inputs are passed via env by the workflow.
 */

const MARKER = "<!-- vercel-preview-link -->";
const VERCEL_API = "https://api.vercel.com";
const GH_API = "https://api.github.com";
const DEFAULT_TTL_SECONDS = 2_592_000; // 30 days; refreshed each deploy. VERCEL_SHARE_LINK_TTL=0 for permanent.

const {
  VERCEL_TOKEN,
  VERCEL_TEAM_ID,
  DEPLOYMENT_ID,
  DEPLOYMENT_URL,
  COMMIT_SHA,
  GIT_REF,
  GITHUB_TOKEN,
  GITHUB_REPOSITORY,
  RUN_URL,
} = process.env;

function fail(message) {
  console.log(message);
  process.exit(1);
}

if (!GITHUB_TOKEN || !GITHUB_REPOSITORY)
  fail("Missing GITHUB_TOKEN or GITHUB_REPOSITORY.");
if (!DEPLOYMENT_ID || !DEPLOYMENT_URL)
  fail("Missing deployment id/url from the Vercel payload.");
if (!VERCEL_TOKEN) fail("Missing VERCEL_TOKEN.");

const [owner, repo] = GITHUB_REPOSITORY.split("/");

// TTL: empty/unset -> default; 0 -> permanent (omit ttl); otherwise seconds.
const ttlRaw = process.env.VERCEL_SHARE_LINK_TTL?.trim();
const ttlSeconds =
  ttlRaw === undefined || ttlRaw === "" ? DEFAULT_TTL_SECONDS : Number(ttlRaw);
if (Number.isNaN(ttlSeconds) || ttlSeconds < 0)
  fail(`Invalid VERCEL_SHARE_LINK_TTL: ${ttlRaw}`);

// --- GitHub REST helper -----------------------------------------------------
async function gh(path, init = {}) {
  const res = await fetch(`${GH_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok)
    fail(
      `GitHub ${init.method ?? "GET"} ${path} -> ${res.status}: ${await res.text()}`,
    );
  return res.status === 204 ? null : res.json();
}

// --- 1. Resolve the open PR for this deployment's commit --------------------
async function resolvePrNumber() {
  if (COMMIT_SHA) {
    const pulls = await gh(
      `/repos/${owner}/${repo}/commits/${COMMIT_SHA}/pulls`,
    );
    const open = pulls.filter((p) => p.state === "open");
    if (open.length > 0) return pickPr(open, `commit ${COMMIT_SHA}`);
  }
  if (GIT_REF) {
    const branch = GIT_REF.replace(/^refs\/heads\//, "");
    const pulls = await gh(
      `/repos/${owner}/${repo}/pulls?head=${owner}:${encodeURIComponent(branch)}&state=open`,
    );
    if (pulls.length > 0) return pickPr(pulls, `branch ${branch}`);
  }
  return null;
}

// Picks the first PR, logging when the match is ambiguous (e.g. stacked PRs).
function pickPr(pulls, source) {
  if (pulls.length > 1)
    console.log(
      `Multiple open PRs for ${source}; posting to #${pulls[0].number}.`,
    );
  return pulls[0].number;
}

// --- 2. Mint the shareable link via Vercel ----------------------------------
// Observed response shape (Vercel types it as an open record, so stay
// defensive and log the raw payload):
//   { "protectionBypass": { "<secret>": { scope, createdAt, expires, ... } } }
// The secret is the key; metadata is the value. We unwrap `protectionBypass`
// when present, then pick the newest `shareable-link` entry.
function extractShareSecret(resp) {
  if (typeof resp !== "object" || resp === null)
    fail(`Unexpected Vercel response (not an object): ${JSON.stringify(resp)}`);

  const wrapped = resp.protectionBypass;
  const map = typeof wrapped === "object" && wrapped !== null ? wrapped : resp;

  const entries = Object.entries(map)
    .filter(
      ([secret, meta]) =>
        typeof meta === "object" &&
        meta !== null &&
        /^[A-Za-z0-9_-]{16,}$/.test(secret),
    )
    .map(([secret, meta]) => ({ secret, meta }))
    .sort(
      (a, b) =>
        (b.meta.createdAt ?? b.meta.lastUpdatedAt ?? 0) -
        (a.meta.createdAt ?? a.meta.lastUpdatedAt ?? 0),
    );

  const chosen =
    entries.find((e) => e.meta.scope === "shareable-link") ?? entries[0];
  if (chosen) return chosen.secret;

  fail(
    `Could not find a share secret in Vercel response: ${JSON.stringify(resp)}`,
  );
}

async function mintShareLink() {
  const query = VERCEL_TEAM_ID ? `?teamId=${VERCEL_TEAM_ID}` : "";
  const body = {};
  if (ttlSeconds > 0) body.ttl = ttlSeconds;

  const res = await fetch(
    `${VERCEL_API}/aliases/${DEPLOYMENT_ID}/protection-bypass${query}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${VERCEL_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  const text = await res.text();
  if (!res.ok) fail(`Vercel protection-bypass PATCH -> ${res.status}: ${text}`);

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    fail(`Vercel response was not JSON: ${text}`);
  }
  // Logged to the Actions log only (never the PR) so the exact shape is on record.
  console.log("Vercel protection-bypass response:", JSON.stringify(json));
  return extractShareSecret(json);
}

// --- 3. Upsert the sticky comment -------------------------------------------
async function findMarkerComment(pr) {
  // Walk every page so the sticky comment is found even on PRs with >100
  // comments; otherwise a missed marker would post a duplicate each deploy.
  for (let page = 1; ; page++) {
    const comments = await gh(
      `/repos/${owner}/${repo}/issues/${pr}/comments?per_page=100&page=${page}`,
    );
    const match = comments.find((c) => c.body?.includes(MARKER));
    if (match) return match;
    if (comments.length < 100) return undefined;
  }
}

async function upsertComment(pr, markdown) {
  const existing = await findMarkerComment(pr);

  if (existing) {
    await gh(`/repos/${owner}/${repo}/issues/comments/${existing.id}`, {
      method: "PATCH",
      body: JSON.stringify({ body: markdown }),
    });
    console.log(`Updated preview-link comment on PR #${pr}.`);
  } else {
    await gh(`/repos/${owner}/${repo}/issues/${pr}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: markdown }),
    });
    console.log(`Created preview-link comment on PR #${pr}.`);
  }
}

// --- main -------------------------------------------------------------------
const pr = await resolvePrNumber();
if (pr === null) {
  console.log("No open PR for this deployment; nothing to comment. Skipping.");
  process.exit(0);
}

const host = new URL(`https://${DEPLOYMENT_URL.replace(/^https?:\/\//, "")}`)
  .hostname;
const secret = await mintShareLink();
const shareUrl = `https://${host}/?_vercel_share=${secret}`;

const shortSha = (COMMIT_SHA ?? "").slice(0, 7);
const expiryNote =
  ttlSeconds > 0
    ? `The link expires in ~${Math.round(ttlSeconds / 86_400)} day(s) and is refreshed on each deploy.`
    : "The link does not expire.";

const body = [
  MARKER,
  "### 🔗 Client preview link",
  "",
  `**[Open the preview ↗](${shareUrl})**`,
  "",
  `This link bypasses deployment protection, so you can share it with clients and stakeholders to review this branch without a Vercel login. ${expiryNote}`,
  "",
  `<sub>Commit \`${shortSha}\`${RUN_URL ? ` · [deploy run](${RUN_URL})` : ""} · updated automatically on each successful preview deploy.</sub>`,
].join("\n");

await upsertComment(pr, body);
```

### 3. Vercel Token and Team ID

**In Vercel:**
1. Create a token at Account Settings → Tokens, scoped to the relevant team. It needs the Shareable Links / Protection Bypass permission.
2. Find your team id at Team Settings → General (or read it from the `teamId` in any project URL).

**In GitHub** (Repo → Settings → Secrets and variables → Actions):
1. Add secret `VERCEL_TOKEN` = the token value.
2. Add secret `VERCEL_TEAM_ID` = the team id.

### 4. Optional: Link Expiry

By default the link expires in 30 days and is refreshed on every deploy, which keeps stale share secrets from accumulating in Vercel. To change it, add a repository **variable** (not a secret) `VERCEL_SHARE_LINK_TTL`:

- Seconds (e.g. `604800` for 7 days)
- `0` for a link that never expires

## Notes

- `repository_dispatch` only fires workflows present on the default branch, so this takes effect once `preview-link.yml` is merged to `main`. The first comment then appears on the next preview deploy of any open PR.
- The Vercel protection-bypass response shape is undocumented (the SDK types it as an open record), so `extractShareSecret` stays defensive and logs the raw response to the Actions log. If a future API change moves the secret, that log shows the exact shape to adjust for.
- Minting is keyed to the immutable per-deployment id, so each deploy produces a fresh link and the sticky comment always shows the latest one. The TTL keeps old secrets self-cleaning.

## Troubleshooting

**Workflow never triggers:**
- Verify the Vercel project is connected to the GitHub repo (Settings → Git).
- Confirm `preview-link.yml` is on the default branch.
- Check the dispatch type matches exactly: `vercel.deployment.success`.

**Comment posts but the link asks for a Vercel login:**
- Confirm `VERCEL_TOKEN` has the Shareable Links / Protection Bypass permission and `VERCEL_TEAM_ID` is correct.
- Inspect the `Vercel protection-bypass response:` line in the Actions log; the link is only as good as the secret the script extracted from it.

**No comment appears:**
- The deploy may have no open PR (the script no-ops for production or merged branches). The Actions log states which case it hit.
