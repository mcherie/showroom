# Playwright E2E on Vercel Preview Deployments

Run Playwright tests automatically against every Vercel preview deployment. Tests execute after the deployment succeeds, using the live preview URL — no local build required in CI.

## How It Works

```
Push → Vercel builds preview → fires repository_dispatch → GitHub Actions runs Playwright against preview URL
```

Vercel sends a `vercel.deployment.success` event to GitHub with the preview URL and git SHA. A GitHub Actions workflow picks that up, checks out the code at that SHA, and runs Playwright against the live deployment.

## Prerequisites

- Vercel project connected to your GitHub repo
- Playwright installed (`pnpm add -D @playwright/test`)
- E2E tests in `e2e/` directory

## Setup

### 1. Playwright Config

The config must accept an external `BASE_URL` for the preview and skip the local dev server when running remotely:

```typescript
// playwright.config.ts
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.BASE_URL || "http://localhost:3000";
const isRemote = !!process.env.BASE_URL;
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "html",
  use: {
    baseURL,
    trace: "on-first-retry",
    ...(bypassSecret && {
      extraHTTPHeaders: {
        "x-vercel-protection-bypass": bypassSecret,
      },
    }),
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  ...(!isRemote && {
    webServer: {
      command: "pnpm dev",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  }),
});
```

Key points:
- `BASE_URL` set → hits the preview URL, no local webServer started
- `BASE_URL` unset → starts `pnpm dev` locally
- `VERCEL_AUTOMATION_BYPASS_SECRET` set → adds the `x-vercel-protection-bypass` header to all requests

### 2. GitHub Actions Workflow

```yaml
# .github/workflows/e2e.yml
name: E2E Tests

on:
  repository_dispatch:
    types:
      - "vercel.deployment.success"

concurrency:
  group: e2e-${{ github.event.client_payload.git.sha }}
  cancel-in-progress: true

jobs:
  e2e:
    name: Playwright
    if: github.event_name == 'repository_dispatch'
    runs-on: ubuntu-latest
    steps:
      - name: Checkout at deployed SHA
        uses: actions/checkout@v4
        with:
          ref: ${{ github.event.client_payload.git.sha }}

      - name: Setup pnpm
        uses: pnpm/action-setup@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "pnpm"

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Install Playwright browsers
        run: npx playwright install --with-deps chromium

      - name: Run E2E tests against preview
        run: pnpm test:e2e
        env:
          BASE_URL: ${{ github.event.client_payload.url }}
          VERCEL_AUTOMATION_BYPASS_SECRET: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}

      - name: Upload test report
        uses: actions/upload-artifact@v4
        if: ${{ !cancelled() }}
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 14
```

The workflow:
- Triggers only on Vercel's `repository_dispatch`, not on push/PR
- Checks out the exact SHA that was deployed (not HEAD)
- Passes the preview URL as `BASE_URL`
- Uploads the Playwright HTML report as an artifact (accessible from the Actions run page)

### 3. Deployment Protection Bypass

If your Vercel project has Deployment Protection enabled (recommended), Playwright needs to bypass it.

**In Vercel Dashboard:**
1. Go to Project → Settings → Deployment Protection
2. Under "Protection Bypass for Automation", click **Generate Secret**
3. Copy the secret value

**In GitHub:**
1. Go to Repo → Settings → Secrets and variables → Actions
2. Add secret: `VERCEL_AUTOMATION_BYPASS_SECRET` = the value from Vercel

The Playwright config adds this as the `x-vercel-protection-bypass` HTTP header on every request when the env var is present.

### 4. Package Scripts

```json
{
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui"
  }
}
```

### 5. Gitignore

```
/test-results/
/playwright-report/
/blob-report/
/playwright/.cache/
```

## Local Development

```bash
# Run against local dev server (starts automatically)
pnpm test:e2e

# Interactive UI mode
pnpm test:e2e:ui

# Run against a specific preview
BASE_URL=https://skills-for-change-abc123.vercel.app pnpm test:e2e
```

## Troubleshooting

**Tests pass locally but fail in CI:**
- Check that `VERCEL_AUTOMATION_BYPASS_SECRET` is set in GitHub Secrets
- Verify the Vercel project has Protection Bypass enabled
- Check the preview URL is accessible (the `repository_dispatch` payload includes it)

**Workflow never triggers:**
- Verify the Vercel project is connected to the GitHub repo (Settings → Git)
- Check the `repository_dispatch` event type matches exactly: `vercel.deployment.success`

**Strict mode violations (element resolves to N elements):**
- Use `getByRole("heading", { name, level })` instead of `getByTestId` for step detection
- If a test ID appears twice (e.g. responsive layouts), scope with `.first()` or a parent locator
