# Update: PostHog Source-Map Upload for Error Tracking

**Date:** July 25, 2026 (credential preflight added August 5, 2026; projectId escaped in the preflight URL September 14, 2026)
**Affects:** `next.config.ts`, `src/lib/posthog-source-maps.ts`, `src/lib/__tests__/posthog-source-maps.test.ts`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.env.example`, `docs/development.md`, `docs/posthog-integration.md`
**Requires:** pnpm 11 (the `allowBuilds` map; see the 2026-05-25 release-cooldown update)
**Skip if:** you removed PostHog or disabled `capture_exceptions` in `instrumentation-client.ts`

## Why

The template enables PostHog Error Tracking (`capture_exceptions: true`), but production stacks bottom out in the minified bundle: every frame is `chunk-abc123.js:1:48210`, which makes triage guesswork. This update wraps the Next.js config with `@posthog/nextjs-config` so production builds generate hidden source maps, inject chunk IDs, upload the maps to PostHog, and delete them afterward (they are never served publicly). Error stacks in PostHog then resolve to real files and lines.

The wrap is guarded on both build-time credentials (`POSTHOG_API_KEY` and `POSTHOG_PROJECT_ID`), so it is strictly opt-in per environment: local, CI, and preview builds without them behave exactly as before, and a half-configured environment (one var set but not the other) skips the upload instead of failing the build. Only the environment with both set (normally Vercel production) uploads.

Credentials being present is not the same as credentials working, and that gap has teeth. `withPostHogConfig` fails the whole build when an upload is rejected: with `@posthog/nextjs-config` 1.9.68 on Next.js 16.2.11, an invalid token ends the build at `runAfterProductionCompile` with exit 1 and leaves 323 `.map` files behind in `.next`. `POSTHOG_API_KEY` is a personal API key tied to one person's account, so it will eventually rotate, expire, or leave with them, and PostHog can have an outage of its own. Losing symbolication for one release is recoverable. A monitoring dependency blocking a hotfix deploy on a Friday is not. So the build asks PostHog whether the credentials still work before wiring the upload in, and on a "no" it logs the reason and builds without the upload.

## What the Change Looks Like

### The preflight check

`src/lib/posthog-source-maps.ts` is a new file. It lives under `src/` so Vitest picks it up; nothing in the app imports it, only `next.config.ts` does.

```typescript
/**
 * Build-time preflight for the PostHog source-map upload in `next.config.ts`.
 *
 * `withPostHogConfig` fails the whole build when the upload is rejected, so an
 * expired key or an unreachable project would block every production deploy.
 * Checking access first lets the build drop the upload and carry on.
 */

const DEFAULT_HOST = "https://us.i.posthog.com";
const DEFAULT_TIMEOUT_MS = 10_000;

export type SourceMapUploadAccess =
  | { ok: true }
  | { ok: false; reason: string };

export type SourceMapUploadAccessOptions = {
  personalApiKey: string;
  projectId: string;
  /** Defaults to the host `@posthog/nextjs-config` uploads to. */
  host?: string;
  timeoutMs?: number;
};

/**
 * Reports whether `personalApiKey` can upload source maps to `projectId`.
 */
export async function checkSourceMapUploadAccess({
  personalApiKey,
  projectId,
  host = DEFAULT_HOST,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: SourceMapUploadAccessOptions): Promise<SourceMapUploadAccess> {
  // Listing symbol sets reads the same resource the upload writes, and an
  // `error_tracking:write` key satisfies its `error_tracking:read` scope, so a
  // key that passes here is a key the upload can use.
  const url = `${host.replace(/\/+$/, "")}/api/projects/${encodeURIComponent(projectId)}/error_tracking/symbol_sets/?limit=1`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${personalApiKey}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `${host} was unreachable (${detail})` };
  }

  if (response.ok) {
    return { ok: true };
  }

  switch (response.status) {
    case 401:
      return {
        ok: false,
        reason: "POSTHOG_API_KEY was rejected (expired, revoked, or mistyped)",
      };
    case 403:
      return {
        ok: false,
        reason:
          "POSTHOG_API_KEY is missing the Error tracking: Write scope on this project",
      };
    case 404:
      return {
        ok: false,
        reason: `project ${projectId} was not found (check POSTHOG_PROJECT_ID and that the key belongs to its organization)`,
      };
    default:
      return {
        ok: false,
        reason: `PostHog answered ${response.status} ${response.statusText}`,
      };
  }
}
```

### The config

`next.config.ts` gains two imports and an async default export. The existing `nextConfig` object is untouched:

```typescript
import { withPostHogConfig } from "@posthog/nextjs-config";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { checkSourceMapUploadAccess } from "./src/lib/posthog-source-maps";

const nextConfig: NextConfig = {
  // ...your existing config, unchanged
};

// PostHog source-map upload: de-minifies production error stacks in Error
// Tracking. On Vercel production the build generates hidden source maps,
// uploads them to PostHog, and deletes them after (never served publicly).
//
// The wrap is applied only when both build-time credentials are present and
// PostHog accepts them. withPostHogConfig fails the build when the upload is
// rejected, so without the preflight an expired key or a PostHog outage would
// block every production deploy. A skipped build is the same build you get
// with no credentials at all: no maps generated, so none can leak to the CDN.
const posthogPersonalApiKey = process.env.POSTHOG_API_KEY;
const posthogProjectId = process.env.POSTHOG_PROJECT_ID;
// Only needed outside the US region (EU is https://eu.posthog.com). Unset, the
// preflight and the upload both fall back to us.i.posthog.com.
const posthogHost = process.env.POSTHOG_HOST;

export default async function config(
  phase: string,
  { defaultConfig }: { defaultConfig: NextConfig },
): Promise<NextConfig> {
  if (
    phase !== PHASE_PRODUCTION_BUILD ||
    !posthogPersonalApiKey ||
    !posthogProjectId
  ) {
    return nextConfig;
  }

  const access = await checkSourceMapUploadAccess({
    personalApiKey: posthogPersonalApiKey,
    projectId: posthogProjectId,
    host: posthogHost,
  });

  if (!access.ok) {
    console.log(
      `[posthog] Source-map upload skipped: ${access.reason}. This build's error stacks will stay minified in Error Tracking.`,
    );
    return nextConfig;
  }

  // As of @posthog/nextjs-config 1.9.68, withPostHogConfig is typed as
  // returning NextConfig but returns the config function Next.js calls with
  // the phase, so it has to be invoked here. Drop the cast once the types
  // match the implementation.
  const withUpload = withPostHogConfig(nextConfig, {
    personalApiKey: posthogPersonalApiKey,
    projectId: posthogProjectId,
    host: posthogHost,
    sourcemaps: { deleteAfterUpload: true },
  }) as unknown as (
    phase: string,
    context: { defaultConfig: NextConfig },
  ) => Promise<NextConfig>;

  return withUpload(phase, { defaultConfig });
}
```

Three details in there are easy to get wrong:

- **The cast is load-bearing.** `withPostHogConfig` is declared as returning `NextConfig`, but it returns the `(phase, { defaultConfig })` function Next.js calls. Next.js invokes an exported config function once and does not call a function it returns, so the wrapper has to be invoked here and its result awaited. Returning a hand-built object instead drops the webpack and compiler hooks, and the plugin prints a warning saying so.
- **The phase gate keeps the check on builds.** Vercel sets these variables for the runtime too, so without `PHASE_PRODUCTION_BUILD` a self-hosted `next start` would call the PostHog API at boot for a decision that only affects builds.
- **Skipping is the same output as having no credentials.** The template never sets `productionBrowserSourceMaps`; the wrapper turns it on for the Turbopack path. Skip the wrap and no maps are produced, so nothing can reach the CDN.

### The tests

`src/lib/__tests__/posthog-source-maps.test.ts`:

```typescript
import { vi } from "vitest";
import { checkSourceMapUploadAccess } from "@/lib/posthog-source-maps";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function respondWith(status: number, statusText = "") {
  fetchMock.mockResolvedValue(new Response(null, { status, statusText }));
}

const credentials = { personalApiKey: "phx_test_key", projectId: "12345" };

describe("checkSourceMapUploadAccess", () => {
  it("grants access when PostHog accepts the key", async () => {
    respondWith(200);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({ ok: true });
  });

  it("asks the project's symbol sets whether the key is usable", async () => {
    respondWith(200);

    await checkSourceMapUploadAccess({
      ...credentials,
      host: "https://eu.posthog.com/",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        "https://eu.posthog.com/api/projects/12345/error_tracking/symbol_sets/",
      ),
      expect.objectContaining({
        headers: { Authorization: "Bearer phx_test_key" },
      }),
    );
  });

  it("encodes a projectId containing a slash in the requested URL", async () => {
    respondWith(200);

    await checkSourceMapUploadAccess({ ...credentials, projectId: "12/34" });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        "/api/projects/12%2F34/error_tracking/symbol_sets/",
      ),
      expect.anything(),
    );
  });

  it("blames the key when PostHog rejects it", async () => {
    respondWith(401);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("POSTHOG_API_KEY"),
    });
  });

  it("blames the scope when the key lacks error tracking write", async () => {
    respondWith(403);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("Error tracking: Write"),
    });
  });

  it("blames the project id when the project is not reachable", async () => {
    respondWith(404);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("12345"),
    });
  });

  it("reports the status for any other rejection", async () => {
    respondWith(503, "Service Unavailable");

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("503"),
    });
  });

  it("denies access when PostHog cannot be reached", async () => {
    fetchMock.mockRejectedValue(new Error("The operation was aborted"));

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("The operation was aborted"),
    });
  });
});
```

### Supporting files

`pnpm-workspace.yaml` allows the `@posthog/cli` build script (pnpm 11 errors on unlisted builders):

```yaml
allowBuilds:
  # Fetches the platform-specific posthog-cli binary that @posthog/nextjs-config
  # shells out to for build-time source-map upload. Must build on Vercel too.
  "@posthog/cli": true
```

`package.json` gains one dev dependency:

```jsonc
"devDependencies": {
  "@posthog/nextjs-config": "^1.9.68",
}
```

`.env.example` documents the build-time variables:

```bash
# Error Tracking source-map upload (build-time only, set in Vercel; not needed
# locally). POSTHOG_API_KEY is a PostHog *personal* API key (phx_...) scoped to
# Error tracking: Write. POSTHOG_PROJECT_ID is the numeric project id. Consumed
# by withPostHogConfig in next.config.ts, which checks them against PostHog and
# skips the upload (with a build log line) if they no longer work.
# POSTHOG_HOST is only needed outside the US region (EU: https://eu.posthog.com).
# POSTHOG_API_KEY=
# POSTHOG_PROJECT_ID=
# POSTHOG_HOST=
```

## Adopting Into an Existing Project

Already running the July version of this update (the wrap without a preflight)? Only steps 3 and 4 are new: add `src/lib/posthog-source-maps.ts` with its test, then replace the ternary export in `next.config.ts` with the async `config` function above.

### 1. Allow the CLI build script first

Add `"@posthog/cli": true` to `allowBuilds` in `pnpm-workspace.yaml` (snippet above) **before** installing. With pnpm 11's `strictDepBuilds`, installing first fails the install (or skips the binary fetch on older setups). If you installed in the wrong order, add the entry and run `pnpm rebuild @posthog/cli`.

### 2. Install the wrapper

```bash
pnpm add -D @posthog/nextjs-config
```

The 7-day release cooldown may hold the resolved version slightly behind the registry's newest; the template landed `1.9.68`. Any version that clears the cooldown is fine.

### 3. Add the preflight check

Create `src/lib/posthog-source-maps.ts` and `src/lib/__tests__/posthog-source-maps.test.ts` with the contents above. If your project keeps tests co-located instead, put the test next to the source; nothing else depends on its location.

### 4. Wrap the Next.js config

In `next.config.ts`, add the imports and replace your `export default nextConfig;` line with the `config` function from the snippet above.

### 5. Document the env vars

Add the `.env.example` block above. The variables stay commented out: they are build-time-only and belong in Vercel, not in local env files.

### 6. Create the credentials and set them in Vercel

1. In PostHog: Settings > Personal API keys > Create key, scoped to **Error tracking: Write** on your project. The key starts with `phx_`.
2. Grab the numeric project ID from Settings > Project.
3. In Vercel project settings, add `POSTHOG_API_KEY` and `POSTHOG_PROJECT_ID`, scoped to the **Production** environment. Preview builds then skip the wrap entirely (the guard sees no key).

Prefer a shared machine account (`bot@yourdomain`) invited to the PostHog organization over an individual's account, so the key survives that person changing teams. PostHog has no service accounts and bills on usage rather than seats, so the extra member costs nothing.

## Verification

Without the credentials, nothing changes:

```bash
pnpm silent:type-check
pnpm silent:test
pnpm silent:build
```

All three pass with the same output as before the change.

With credentials PostHog rejects, the build survives:

```bash
POSTHOG_API_KEY=phx_not_a_real_key POSTHOG_PROJECT_ID=12345 pnpm build
```

The build prints one line per config load and finishes successfully:

```
[posthog] Source-map upload skipped: POSTHOG_API_KEY was rejected (expired, revoked, or mistyped). This build's error stacks will stay minified in Error Tracking.
```

`find .next/static -name "*.map"` then returns nothing, confirming the skip ships no browser maps. (`.next/server` and `.next/build` keep their own maps either way; Next.js generates those for server code and never serves them.)

To prove the upload path end to end, run one local build with real credentials (do not put them in `.env.local`, just inline them once):

```bash
POSTHOG_API_KEY=phx_... POSTHOG_PROJECT_ID=... pnpm build
```

The build log gains PostHog upload lines, and the uploaded symbol sets appear in PostHog under Error tracking > Symbol sets. After the next production deploy, new exceptions in Error Tracking show application frames (`src/components/...`) instead of minified chunk positions. Stacks captured before the deploy stay minified; only errors from builds that uploaded maps resolve.

## Gotchas

- **Probe the symbol sets, not the project.** `GET /api/projects/:id/` is the obvious health check and the wrong one: it requires the `project:read` scope, so the minimal key this update tells you to create (Error tracking: Write only) gets a 403 and the build skips every upload forever. Listing symbol sets requires `error_tracking:read`, and PostHog's scope check accepts `error_tracking:write` wherever `error_tracking:read` is required, so the upload key passes its own preflight.
- **The preflight narrows the window, it does not close it.** A PostHog outage that starts between the probe and the upload still fails the build. Nothing short of a post-build upload step removes that, and the exposure is seconds per build.
- **Keep `withPostHogConfig` outermost when composing wrappers.** If your project also wraps the config (`withBotId`, `withSerwist`, `withNextIntl`), compose those first and pass the result in where the snippet passes `nextConfig`. The plugin's hooks only survive if it is the outer wrapper, and it prints a warning when Next.js never calls the function it returned.
- **A second compilation can outlive the delete pass.** The wrapper deletes the maps it uploaded, which covers the main build. Projects that emit a separate bundle (a Serwist service worker, for instance) can be left with a stray `.map` beside it; those need a post-build sweep of their own. The template emits no second bundle.
- **The preflight runs once per config load, so its log line repeats.** Next.js re-imports `next.config.ts` a few times per build, in fresh module scopes, which defeats both module-level and `globalThis` memoization. Three identical skip lines in a build log are expected.
- **A skip is quiet in PostHog, loud only in the build log.** Nothing alerts on it. If losing symbolication silently matters to you, alert on the `[posthog] Source-map upload skipped` string in your build logs. That is also the trigger to rotate the key.
- **Region hosts.** `@posthog/nextjs-config` defaults to `https://us.i.posthog.com` and both `us.i.posthog.com` and `us.posthog.com` answer the API, so US projects need nothing. Outside the US, set `POSTHOG_HOST` (EU is `https://eu.posthog.com`); it feeds the preflight and the upload together, so they can never disagree about which region to talk to. Do not point it at an ingestion-only proxy or your own rewrite path (`/ingest`): the CLI needs the API.
- **Project API key vs personal API key.** `NEXT_PUBLIC_POSTHOG_KEY` (`phc_...`) cannot upload source maps. The wrap needs a personal key (`phx_...`) with Error tracking write scope. Keep it out of anything `NEXT_PUBLIC_`.
- **Turbo monorepos only:** if your project graduated to a turborepo, add `POSTHOG_API_KEY`, `POSTHOG_PROJECT_ID`, and `POSTHOG_HOST` to the build task's `env` allowlist in `turbo.json`, or turbo strips them from the build environment and the guard silently never activates.

## CLAUDE.md Update

No direct CLAUDE.md changes: the template routes environment and analytics documentation out of CLAUDE.md. The variables are documented in `docs/development.md` (Environment Variables) and `docs/posthog-integration.md` gains a short "Error tracking source maps" section pointing back to this update.

If your fork predates that docs restructure and still has an Environment Variables section in CLAUDE.md, add this block there after the required PostHog vars instead:

````markdown
Optional, build-time only (set in Vercel, not locally). Enables source-map upload to PostHog Error Tracking so production stacks de-minify (see `docs/updates/2026-07-25-posthog-source-map-upload.md`):
```bash
POSTHOG_API_KEY=phx_personal_api_key   # personal API key scoped to Error tracking: Write
POSTHOG_PROJECT_ID=12345               # numeric project id
POSTHOG_HOST=https://eu.posthog.com    # only outside the US region
```
````
