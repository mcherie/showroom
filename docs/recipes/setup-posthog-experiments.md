# PostHog A/B Experiments on Static Pages (Zero Flicker)

Run PostHog experiments on statically generated pages with no variant
flicker, no loss of CDN caching, and a hard guarantee that the variant a
visitor sees is the variant PostHog records.

**Use case:** A/B testing marketing pages that are fully static (SSG).
Client-side flag evaluation flashes the control variant before swapping;
server-side evaluation forces dynamic rendering and gives up the CDN. This
recipe keeps both: pages stay static, the assigned variant is in the first
painted frame, and exposure tracking provably agrees with what was served.

**When NOT to use this:** if your pages are already dynamically rendered
per request, skip all of this. Evaluate flags server-side with
posthog-node in the page itself; it is simpler and equally correct. This
recipe exists specifically for the static-pages constraint.

Reference implementation: the rangle.io site
(`agentic-rangleio`, `docs/experiments.md` there), where this system runs
in production.

## How It Works

```
Request → proxy assigns variant (PostHog's own hash) → cookies on response
        → inline script stamps <html data-exp-*> during HTML parse
        → CSS shows exactly one server-rendered variant (pre-paint, no flicker)
        → posthog-js bootstraps identity + flags from the same cookies
        → exposure events report the variant that was actually served
```

Four properties enforce tracking consistency; every piece of code below
exists to protect one of them:

1. **One identity.** The proxy reads PostHog's own cookie
   (`ph_<key>_posthog`). On first visit it mints a UUID and seeds that
   same cookie in posthog-js's format, so the SDK adopts the proxy's id
   at init instead of generating its own.
2. **One algorithm.** The proxy buckets visitors with PostHog's exact
   variant hash (`sha1("<flagKey>.<distinctId>variant")` walked against
   cumulative rollout percentages). Same id + same algorithm + same
   config means PostHog's server computes the identical variant later.
3. **One report.** posthog-js is bootstrapped with the cookies' identity
   and assignments, so `getFeatureFlag()` returns the served variant from
   the first call and `$feature_flag_called` (experiment exposure) is
   correct.
4. **One config.** A registry file in the repo is the source of truth for
   variants and rollout percentages; the PostHog flag mirrors it, and a
   parity script diffs them. Rollout changes go through the registry plus
   a redeploy, never the PostHog UI alone.

All variants of an experiment surface are server-rendered into the static
HTML (design them equal-size so nothing shifts). Control is the default
that shows when anything at all goes wrong: bots, cookieless visitors,
script errors, deleted flags.

## Prerequisites

- `posthog-js` and `posthog-node` installed (both ship with this template)
- posthog-js initialized in `instrumentation-client.ts`
- Next.js 16 (`proxy.ts` convention; on Next 15 the same code works as
  `middleware.ts` with a Node runtime note)
- Pages served statically; a Vercel-style CDN in front is fine because
  the proxy runs before the cache

## Setup

Create `src/lib/experiments/` and add the files below. They are
dependency-free except for posthog-js at the edges, and deliberately
project-agnostic: nothing here knows what you are testing.

### 1. The registry (source of truth)

```typescript
// src/lib/experiments/registry.ts
/**
 * Experiment registry: the single source of truth for A/B experiments.
 *
 * Every surface (edge assignment, boot script, client bootstrap, inline
 * picker) reads this map. The matching PostHog feature flag must mirror
 * each definition exactly; run `bun scripts/check-experiment-parity.ts`
 * after editing this file or the flag in the PostHog UI. Rollout changes
 * go through this registry plus a redeploy, never the PostHog UI alone:
 * the proxy assigns variants from these percentages, so a UI-only edit
 * silently diverges from what visitors are served.
 *
 * Keep this module dependency-free (no node/react imports). It is
 * consumed by the Node proxy, client components, and scripts alike.
 */

/** Every experiment must include a variant with this key. */
export const CONTROL_VARIANT = "control";

export type ExperimentStatus = "off" | "live";

/**
 * How the winning variant reaches the visitor:
 * - "pre-paint": proxy-assigned cookie + inline head script sets a
 *   `data-exp-<flag>` attribute on <html> before first paint; CSS gates
 *   which server-rendered variant is visible. Zero flicker; use for
 *   above-the-fold or site-wide surfaces.
 * - "inline": the <Experiment>/<Variant> components resolve the flag
 *   client-side after hydration. Accepts a brief control flash for
 *   first-time visitors; use for below-the-fold content tweaks.
 */
export type ExperimentDelivery = "pre-paint" | "inline";

export interface ExperimentVariant {
  key: string;
  /** Share of visitors bucketed into this variant. Must sum to 100. */
  rolloutPercentage: number;
}

export interface ExperimentDefinition {
  /** PostHog feature flag key (kebab-case, matches the flag in the UI). */
  flag: string;
  variants: readonly ExperimentVariant[];
  status: ExperimentStatus;
  delivery: ExperimentDelivery;
}

export const EXPERIMENTS = {
  // Example entry. Replace with your first experiment; keep status "off"
  // until the PostHog flag exists and the parity check passes.
  HERO_CTA: {
    flag: "hero-cta",
    variants: [
      { key: CONTROL_VARIANT, rolloutPercentage: 50 },
      { key: "outcome-led", rolloutPercentage: 50 },
    ],
    status: "off",
    delivery: "pre-paint",
  },
} as const satisfies Record<string, ExperimentDefinition>;

export type ExperimentKey = keyof typeof EXPERIMENTS;

/** Widened view for consumers that iterate (avoids literal-type narrowing). */
const ALL_EXPERIMENTS: readonly ExperimentDefinition[] =
  Object.values(EXPERIMENTS);

export function liveExperiments(): readonly ExperimentDefinition[] {
  return ALL_EXPERIMENTS.filter((e) => e.status === "live");
}

export function getExperimentByFlag(
  flag: string,
): ExperimentDefinition | undefined {
  return ALL_EXPERIMENTS.find((e) => e.flag === flag);
}

export function isRegisteredVariant(
  experiment: ExperimentDefinition,
  variant: string,
): boolean {
  return experiment.variants.some((v) => v.key === variant);
}
```

### 2. Bucketing (PostHog's exact hash)

```typescript
// src/lib/experiments/bucketing.ts
import { createHash } from "node:crypto";

import {
  CONTROL_VARIANT,
  type ExperimentDefinition,
  type ExperimentVariant,
} from "./registry";

/**
 * Deterministic variant bucketing, replicating PostHog's algorithm
 * exactly (posthog-node FeatureFlagsPoller.getMatchingVariant, mirrored
 * across all their SDKs):
 *
 *   hash = parseInt(sha1(`${flagKey}.${distinctId}variant`).hex[0..15], 16)
 *          / 0xfffffffffffffff                          // float in [0, 1)
 *   walk variants in order; match where valueMin <= hash < valueMax,
 *   with bounds built from cumulative rollout percentages.
 *
 * The proxy assigns with this before posthog-js has loaded, and PostHog's
 * server re-evaluates the same flag later. Both must land on the same
 * variant or exposure tracking disagrees with what was shown. Pin this
 * against posthog-node's own implementation with the vector script (see
 * "Launch and verify" below) and regenerate the fixture after posthog-node
 * upgrades.
 *
 * Server-only (node:crypto): used by the proxy and scripts, never shipped
 * to the client. The client learns its variant from the cookie.
 */

// biome-ignore lint/correctness/noPrecisionLoss: literal copied from posthog-node; both sides round to the same double, which is what keeps the division identical
const LONG_SCALE = 0xfffffffffffffff;

export function bucketingHash(
  flagKey: string,
  distinctId: string,
  salt = "",
): number {
  const hex = createHash("sha1")
    .update(`${flagKey}.${distinctId}${salt}`)
    .digest("hex");
  return Number.parseInt(hex.slice(0, 15), 16) / LONG_SCALE;
}

export function assignVariant(
  experiment: Pick<ExperimentDefinition, "flag" | "variants">,
  distinctId: string,
): string {
  const hashValue = bucketingHash(experiment.flag, distinctId, "variant");
  let valueMin = 0;
  for (const variant of experiment.variants as readonly ExperimentVariant[]) {
    const valueMax = valueMin + variant.rolloutPercentage / 100;
    if (hashValue >= valueMin && hashValue < valueMax) {
      return variant.key;
    }
    valueMin = valueMax;
  }
  // Unreachable when percentages sum to 100, but float accumulation makes
  // control the safe landing spot.
  return CONTROL_VARIANT;
}
```

### 3. Cookie codec (the encoding contract)

```typescript
// src/lib/experiments/cookies.ts
/**
 * Cookie codec shared by the proxy (edge assignment), the pre-paint boot
 * script, and the posthog-js bootstrap in instrumentation-client.
 *
 * Two cookies are involved:
 *
 * 1. PostHog's own identity cookie, `ph_<projectApiKey>_posthog`.
 *    posthog-js mirrors `distinct_id` into it as URI-encoded JSON. The
 *    proxy reads it to bucket returning visitors, and seeds it (same
 *    format, `{ distinct_id }` only) for first-time visitors so
 *    posthog-js adopts the proxy-minted id natively on init.
 *
 * 2. The assignment cookie `exp_assignments`: a JSON map of
 *    flag key -> assigned variant. Written by the proxy, read pre-paint
 *    by the boot script and at init by the posthog-js bootstrap.
 *
 * ENCODING CONTRACT (getting this wrong silently forks identities):
 * serializers return PLAIN JSON. Next's request/response cookies and
 * posthog-js both apply encodeURIComponent/decodeURIComponent at the
 * header boundary themselves. Pre-encoding here double-encodes the seeded
 * identity cookie, posthog-js fails to parse it and mints a different
 * distinct_id, and edge assignment disagrees with client tracking.
 * Parsers tolerate both encoded values (document.cookie readers see the
 * wire form) and decoded values (request.cookies decodes for us).
 *
 * Everything here is isomorphic (no node imports) and never throws on
 * malformed input: a bad cookie parses to null and the visitor falls
 * back to control.
 */

export const ASSIGNMENT_COOKIE_NAME = "exp_assignments";

/** Matches posthog-js's default cookie expiry. */
export const IDENTITY_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
export const ASSIGNMENT_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function posthogCookieName(projectApiKey: string): string {
  return `ph_${projectApiKey}_posthog`;
}

/**
 * Extract one cookie's raw (still-encoded) value from a `document.cookie`
 * or Cookie-header style string ("a=1; b=2"). Exact name match only.
 */
export function readCookieValue(
  cookieString: string,
  name: string,
): string | null {
  for (const pair of cookieString.split(";")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    if (pair.slice(0, eq).trim() === name) {
      return pair.slice(eq + 1).trim();
    }
  }
  return null;
}

function decodeJson(rawValue: string): unknown {
  try {
    return JSON.parse(decodeURIComponent(rawValue));
  } catch {
    try {
      return JSON.parse(rawValue);
    } catch {
      return null;
    }
  }
}

/** Pull `distinct_id` out of a PostHog identity cookie value. */
export function parseDistinctIdCookie(rawValue: string): string | null {
  const parsed = decodeJson(rawValue);
  if (parsed === null || typeof parsed !== "object") return null;
  const distinctId = (parsed as Record<string, unknown>).distinct_id;
  return typeof distinctId === "string" && distinctId.length > 0
    ? distinctId
    : null;
}

/**
 * Minimal identity payload for seeding. posthog-js merges the cookie into
 * its persisted props on init, so `distinct_id` is all it needs.
 */
export function serializeDistinctIdCookie(distinctId: string): string {
  return JSON.stringify({ distinct_id: distinctId });
}

/** Parse the assignment cookie into a flag -> variant map. */
export function parseAssignmentCookie(
  rawValue: string,
): Record<string, string> | null {
  const parsed = decodeJson(rawValue);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const assignments: Record<string, string> = {};
  for (const [flag, variant] of Object.entries(parsed)) {
    if (typeof variant !== "string") return null;
    assignments[flag] = variant;
  }
  return assignments;
}

export function serializeAssignmentCookie(
  assignments: Record<string, string>,
): string {
  return JSON.stringify(assignments);
}
```

### 4. Edge assignment in the proxy

```typescript
// src/lib/experiments/proxy-assignment.ts
import type { NextRequest, NextResponse } from "next/server";

import { assignVariant } from "./bucketing";
import {
  ASSIGNMENT_COOKIE_MAX_AGE_SECONDS,
  ASSIGNMENT_COOKIE_NAME,
  IDENTITY_COOKIE_MAX_AGE_SECONDS,
  parseAssignmentCookie,
  parseDistinctIdCookie,
  posthogCookieName,
  serializeAssignmentCookie,
  serializeDistinctIdCookie,
} from "./cookies";
import { isRegisteredVariant, liveExperiments } from "./registry";

/**
 * Edge half of experiment delivery, called from the proxy on every
 * non-bot page request:
 *
 * 1. Resolve the visitor's PostHog identity from the `ph_<key>_posthog`
 *    cookie, minting and seeding one (posthog-js's own format) on first
 *    visit so the client adopts the same distinct_id at init.
 * 2. Bucket the visitor into a variant for every live experiment with
 *    the same hash PostHog's server uses, honoring a prior sticky
 *    assignment when it is still valid against the registry.
 * 3. Persist assignments in the assignment cookie, which the pre-paint
 *    boot script and the posthog-js bootstrap read client-side.
 *
 * Assignments for flags that left the registry (experiment concluded or
 * paused) are dropped, so a stale cookie can never resurrect a variant
 * the deploy no longer ships. Callers wrap this in try/catch and fail
 * open to control.
 */
export function applyExperimentAssignments(
  request: NextRequest,
  response: NextResponse,
): void {
  const experiments = liveExperiments();
  if (experiments.length === 0) return;

  const projectKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!projectKey) return;

  const secure = request.nextUrl.protocol === "https:";
  const identityCookieName = posthogCookieName(projectKey);
  const rawIdentity = request.cookies.get(identityCookieName)?.value;
  let distinctId = rawIdentity ? parseDistinctIdCookie(rawIdentity) : null;
  if (!distinctId) {
    distinctId = crypto.randomUUID();
    response.cookies.set(
      identityCookieName,
      serializeDistinctIdCookie(distinctId),
      {
        path: "/",
        sameSite: "lax",
        secure,
        maxAge: IDENTITY_COOKIE_MAX_AGE_SECONDS,
        // posthog-js must read this cookie to adopt the minted id.
        httpOnly: false,
      },
    );
  }

  const rawAssignments = request.cookies.get(ASSIGNMENT_COOKIE_NAME)?.value;
  const existing =
    (rawAssignments ? parseAssignmentCookie(rawAssignments) : null) ?? {};

  const next: Record<string, string> = {};
  for (const experiment of experiments) {
    const sticky = existing[experiment.flag];
    next[experiment.flag] =
      sticky && isRegisteredVariant(experiment, sticky)
        ? sticky
        : assignVariant(experiment, distinctId);
  }

  const unchanged =
    Object.keys(existing).length === Object.keys(next).length &&
    Object.entries(next).every(([flag, variant]) => existing[flag] === variant);
  if (unchanged) return;

  response.cookies.set(
    ASSIGNMENT_COOKIE_NAME,
    serializeAssignmentCookie(next),
    {
      path: "/",
      sameSite: "lax",
      secure,
      maxAge: ASSIGNMENT_COOKIE_MAX_AGE_SECONDS,
      // Read pre-paint by the boot script and at init by the bootstrap.
      httpOnly: false,
    },
  );
}
```

Wire it into the proxy. If you do not have one, create it; if you do,
add the bot handling and the fail-open call:

```typescript
// proxy.ts  (project root, next to next.config.ts; Next 16 renamed
// middleware to proxy and runs it on the Node runtime)
import { type NextRequest, NextResponse } from "next/server";

import { applyExperimentAssignments } from "@/lib/experiments/proxy-assignment";

// Crawlers are pinned to control: no experiment cookies, no Set-Cookie
// noise, every crawl sees the same baseline content. Extend as needed.
const CRAWLERS = [
  "Googlebot",
  "Bingbot",
  "Slurp",
  "DuckDuckBot",
  "Baiduspider",
  "YandexBot",
  "Applebot",
  "GPTBot",
  "ClaudeBot",
  "PerplexityBot",
  "CCBot",
  "Bytespider",
  "Amazonbot",
  "FacebookBot",
] as const;

export function proxy(request: NextRequest) {
  const lowered = (request.headers.get("user-agent") ?? "").toLowerCase();
  const response = NextResponse.next();

  const isBot = CRAWLERS.some((c) => lowered.includes(c.toLowerCase()));
  if (!isBot) {
    try {
      applyExperimentAssignments(request, response);
    } catch {
      // Fail open: assignment must never break a page request. The
      // visitor simply has no cookies and sees control.
    }
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except API routes, build assets, the PostHog ingest
    // proxy, and static files. Adjust to your project's exclusions.
    "/((?!api|_next/static|_next/image|ingest|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4|woff|woff2|otf|ttf|eot|ico)$).*)",
  ],
};
```

### 5. Pre-paint boot script

```typescript
// src/lib/experiments/boot-script.ts
import { ASSIGNMENT_COOKIE_NAME } from "./cookies";
import { CONTROL_VARIANT, type ExperimentDefinition } from "./registry";

/**
 * Build the pre-paint inline script for "pre-paint" delivery experiments.
 *
 * The script reads the proxy's assignment cookie and stamps
 * `data-exp-<flag>="<variant>"` onto <html> for every valid non-control
 * assignment, all during HTML parsing, before first paint. CSS keyed on
 * those attributes then decides which server-rendered variant is
 * visible: no flicker, no hydration involvement (<html> should carry
 * suppressHydrationWarning, which most theme setups already add).
 *
 * Control needs no attribute: it is the styled default, which also makes
 * it the automatic outcome for bots, cookieless visitors, and script
 * errors. Registry data is inlined at build time; a variant that left
 * the registry is ignored even if a stale cookie still names it.
 */
export function buildBootScript(
  experiments: readonly Pick<ExperimentDefinition, "flag" | "variants">[],
): string {
  const live = Object.fromEntries(
    experiments.map((e) => [e.flag, e.variants.map((v) => v.key)]),
  );
  return (
    "(function(){try{" +
    `var live=${JSON.stringify(live)};` +
    `var m=document.cookie.match(/(?:^|;\\s*)${ASSIGNMENT_COOKIE_NAME}=([^;]*)/);` +
    "if(!m)return;" +
    "var a=JSON.parse(decodeURIComponent(m[1]));" +
    "for(var f in live){" +
    "var v=a[f];" +
    `if(typeof v==="string"&&v!=="${CONTROL_VARIANT}"&&live[f].indexOf(v)!==-1){` +
    'document.documentElement.setAttribute("data-exp-"+f,v)' +
    "}}}catch(e){}})();"
  );
}
```

```tsx
// src/components/experiment-boot-script.tsx
import { buildBootScript } from "@/lib/experiments/boot-script";
import { liveExperiments } from "@/lib/experiments/registry";

/**
 * Deliberately a PLAIN inline <script>, not next/script: in the App
 * Router, `strategy="beforeInteractive"` queues inline scripts on
 * `self.__next_s` and executes them at framework bootstrap, AFTER first
 * paint, so the control variant visibly flashes before the assigned one
 * swaps in. A raw script element executes synchronously during HTML
 * parsing, before anything below it is painted, which is the entire
 * point. This is the pattern Next's own "preventing flash before
 * hydration" guide prescribes.
 */
export function ExperimentBootScript() {
  const experiments = liveExperiments().filter(
    (e) => e.delivery === "pre-paint",
  );
  if (experiments.length === 0) return null;

  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: content is built from the static registry (no user input), and it must be a parser-executed inline script to run before first paint.
      dangerouslySetInnerHTML={{ __html: buildBootScript(experiments) }}
    />
  );
}
```

Mount it in the root layout, early in `<body>`, ABOVE any experiment
surface (the parser must execute it before the surface's markup):

```tsx
// src/app/layout.tsx (excerpt)
<body>
  <ExperimentBootScript />
  {/* ...header with experiment surface, rest of the app... */}
</body>
```

### 6. posthog-js bootstrap

```typescript
// src/lib/experiments/bootstrap.ts
import {
  ASSIGNMENT_COOKIE_NAME,
  parseAssignmentCookie,
  parseDistinctIdCookie,
  posthogCookieName,
  readCookieValue,
} from "./cookies";
import {
  type ExperimentDefinition,
  isRegisteredVariant,
  liveExperiments,
} from "./registry";

export interface ExperimentBootstrap {
  distinctID: string;
  featureFlags: Record<string, string>;
}

/**
 * Build the posthog-js `bootstrap` init option from the cookies the
 * proxy set, so the SDK starts with the edge-assigned identity and flag
 * values instead of waiting a network round trip: `getFeatureFlag()`
 * returns the variant the visitor is actually seeing from the first
 * call, and the exposure event reports it correctly.
 *
 * posthog-js only uses `bootstrap.distinctID` when it has no persisted
 * identity of its own, so a returning visitor whose localStorage
 * survived a cookie wipe keeps their original id (the agreement-check
 * event measures how often that forks assignment). Flags are filtered
 * against the live registry so a stale cookie cannot bootstrap a
 * concluded experiment.
 *
 * Returns null when the identity cookie is absent (bots, proxy failure,
 * or no prior experiment session): init proceeds without a bootstrap
 * key, exactly as before experiments existed. A returning visitor who
 * was seeded during an earlier experiment still gets a bootstrap with
 * empty featureFlags after that experiment concludes; that is harmless.
 */
export function readExperimentBootstrap(
  cookieString: string,
  projectApiKey: string,
  experiments: readonly ExperimentDefinition[] = liveExperiments(),
): ExperimentBootstrap | null {
  const rawIdentity = readCookieValue(
    cookieString,
    posthogCookieName(projectApiKey),
  );
  const distinctID = rawIdentity ? parseDistinctIdCookie(rawIdentity) : null;
  if (!distinctID) return null;

  const rawAssignments = readCookieValue(cookieString, ASSIGNMENT_COOKIE_NAME);
  const assignments = rawAssignments
    ? parseAssignmentCookie(rawAssignments)
    : null;

  const featureFlags: Record<string, string> = {};
  if (assignments) {
    for (const experiment of experiments) {
      const variant = assignments[experiment.flag];
      if (variant && isRegisteredVariant(experiment, variant)) {
        featureFlags[experiment.flag] = variant;
      }
    }
  }

  return { distinctID, featureFlags };
}
```

Wire it into the existing init:

```typescript
// instrumentation-client.ts (excerpt)
import { readExperimentBootstrap } from "@/lib/experiments/bootstrap";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
if (posthogKey) {
  // Null when the proxy set nothing; init is then byte-identical to the
  // pre-experiments config.
  const bootstrap = readExperimentBootstrap(document.cookie, posthogKey);

  posthog.init(posthogKey, {
    // ...your existing options...
    ...(bootstrap ? { bootstrap } : {}),
  });
}
```

### 7. Exposure and the agreement monitor

```tsx
// src/lib/experiments/exposure.tsx
"use client";

import posthog from "posthog-js";
import { useEffect } from "react";

import {
  ASSIGNMENT_COOKIE_NAME,
  parseAssignmentCookie,
  parseDistinctIdCookie,
  posthogCookieName,
  readCookieValue,
} from "./cookies";
import { liveExperiments } from "./registry";

// Long enough for the /flags round trip to have replaced bootstrapped
// values on effectively every session that matters. Sessions that end
// sooner drop out of the denominator; they never produce wrong data.
const AGREEMENT_CHECK_DELAY_MS = 5000;
const SESSION_GUARD_KEY = "exp_assignments_checked";

/**
 * Client half of experiment tracking, mounted once near the root:
 *
 * 1. Exposure: reads each live flag on mount, which makes posthog-js
 *    emit `$feature_flag_called` with the bootstrapped (edge-assigned)
 *    value. That event is PostHog's experiment enrollment signal, so it
 *    must carry the variant the visitor is actually seeing.
 *
 * 2. Agreement check: once per session, after PostHog's server has had
 *    time to re-evaluate flags, emits `experiment_assignment_check`
 *    comparing the edge assignment (cookies) against the SDK's view
 *    (variant and distinct_id). This is the live monitor for identity
 *    forks and registry-vs-PostHog drift. Suggested gate: disagreement
 *    above ~2% in the first 48h means pause and investigate.
 */
export function ExperimentExposure() {
  useEffect(() => {
    const experiments = liveExperiments().filter(
      (e) => e.delivery === "pre-paint",
    );
    if (experiments.length === 0) return;

    for (const experiment of experiments) {
      try {
        posthog.getFeatureFlag(experiment.flag);
      } catch {
        // Analytics must never break the page.
      }
    }

    try {
      if (sessionStorage.getItem(SESSION_GUARD_KEY) === "1") return;
    } catch {
      return;
    }

    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(SESSION_GUARD_KEY, "1");

        const cookieString = document.cookie;
        const rawAssignments = readCookieValue(
          cookieString,
          ASSIGNMENT_COOKIE_NAME,
        );
        const assignments = rawAssignments
          ? parseAssignmentCookie(rawAssignments)
          : null;
        if (!assignments) return;

        const projectKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
        const rawIdentity = projectKey
          ? readCookieValue(cookieString, posthogCookieName(projectKey))
          : null;
        const edgeDistinctId = rawIdentity
          ? parseDistinctIdCookie(rawIdentity)
          : null;
        const sdkDistinctId = posthog.get_distinct_id() ?? "";

        for (const experiment of experiments) {
          const edgeVariant = assignments[experiment.flag];
          if (!edgeVariant) continue;
          const sdkVariant = posthog.getFeatureFlag(experiment.flag);
          posthog.capture("experiment_assignment_check", {
            flag: experiment.flag,
            edge_variant: edgeVariant,
            sdk_variant: typeof sdkVariant === "string" ? sdkVariant : "",
            edge_distinct_id: edgeDistinctId ?? "",
            sdk_distinct_id: sdkDistinctId,
            ids_match:
              Boolean(edgeDistinctId) && edgeDistinctId === sdkDistinctId,
            variants_match: sdkVariant === edgeVariant,
          });
        }
      } catch {
        // Same rule: never let the monitor break the page.
      }
    }, AGREEMENT_CHECK_DELAY_MS);

    return () => clearTimeout(timer);
  }, []);

  return null;
}
```

Mount `<ExperimentExposure />` once in your providers or root layout
client tree.

It deliberately handles only "pre-paint" experiments. For "inline"
experiments, posthog-js emits `$feature_flag_called` automatically when
`useExperimentVariant` calls `posthog.getFeatureFlag()` on mount, so no
separate exposure call is needed; adding one would only duplicate the
event.

### 8. The experiment surface

For **pre-paint** experiments, server-render every variant inside a
`data-exp` wrapper and let CSS pick one. Design variants to occupy
identical space (same fixed heights) so the choice never shifts layout;
that is what keeps CLS at zero.

```tsx
<div data-exp="hero-cta">
  <div data-exp-variant="control">
    <HeroCta headline="Talk to us about your roadmap" />
  </div>
  <div data-exp-variant="outcome-led">
    <HeroCta headline="Ship your next release faster" />
  </div>
</div>
```

```css
/* globals.css: two rules per experiment plus one generic default.
   No attribute on <html> (bots, cookieless, failures) means control. */
[data-exp] [data-exp-variant]:not([data-exp-variant="control"]) {
  display: none;
}
html[data-exp-hero-cta="outcome-led"]
  [data-exp="hero-cta"]
  [data-exp-variant="control"] {
  display: none;
}
html[data-exp-hero-cta="outcome-led"]
  [data-exp="hero-cta"]
  [data-exp-variant="outcome-led"] {
  display: block;
}
```

For **inline** experiments (below the fold, flicker-tolerant), use a
context pair resolved on the posthog-js singleton:

```tsx
// src/lib/experiments/use-experiment-variant.ts
"use client";

import posthog from "posthog-js";
import { useEffect, useState } from "react";

import {
  CONTROL_VARIANT,
  getExperimentByFlag,
  isRegisteredVariant,
} from "./registry";

/**
 * Control until proven otherwise: the server render, unregistered or
 * non-live flags, opted-out visitors, and the window before flags
 * resolve all yield "control". With the proxy bootstrap in place the
 * real variant is available at hydration, so the swap happens at most
 * once, immediately.
 */
export function useExperimentVariant(flag: string): string {
  const [variant, setVariant] = useState<string>(CONTROL_VARIANT);

  useEffect(() => {
    const experiment = getExperimentByFlag(flag);
    if (!experiment || experiment.status !== "live") return;

    const apply = () => {
      try {
        const value = posthog.getFeatureFlag(experiment.flag);
        if (
          typeof value === "string" &&
          isRegisteredVariant(experiment, value)
        ) {
          setVariant(value);
        }
      } catch {
        // Flag resolution failing means the visitor stays on control.
      }
    };

    apply();
    return posthog.onFeatureFlags(apply);
  }, [flag]);

  return variant;
}
```

```tsx
// src/components/experiment.tsx
"use client";

import { createContext, type ReactNode, useContext } from "react";

import { CONTROL_VARIANT } from "@/lib/experiments/registry";
import { useExperimentVariant } from "@/lib/experiments/use-experiment-variant";

const ExperimentContext = createContext<string>(CONTROL_VARIANT);

export function Experiment({
  flag,
  children,
}: {
  flag: string;
  children: ReactNode;
}) {
  const variant = useExperimentVariant(flag);
  return (
    <ExperimentContext.Provider value={variant}>
      {children}
    </ExperimentContext.Provider>
  );
}

export function Variant({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const active = useContext(ExperimentContext);
  if (active !== name) return null;
  return <>{children}</>;
}
```

If your project renders MDX with a components map, register `Experiment`
and `Variant` there and authors can declare variants directly in content.

## PostHog Configuration

Create the feature flag to mirror the registry exactly:

- Same key, same variant keys **in the same order** (order feeds the
  cumulative hash walk), same rollout percentages
- One release condition: all users, 100% rollout, no property filters
  (the proxy assumes every visitor matches)
- **Experience continuity OFF** ("persist flag across authentication
  steps"). It is incompatible with bootstrapped flags.

Two gotchas when creating the experiment through PostHog's wizard:

1. The wizard creates the flag with experience continuity ON by default.
   Turn it off on the flag before launch.
2. The flag stays INACTIVE until the experiment launches. A parity check
   reporting "live in the registry but inactive in PostHog" is expected
   while the experiment is a draft.

Experiment metrics: make the primary metric a funnel on a conversion
event filtered to the experiment surface for BOTH variants (e.g. CTA
clicked where location is one of the two surface locations). Do not
filter the primary metric to a variant-only event: control can never
fire it, so the test variant wins by definition and measures nothing.
Set "Include people when: Feature flag is called" (that is exactly what
the exposure component emits) and keep "Exclude multivariate users" on;
it quietly removes forked-identity visitors from analysis.

## Launch and Verify

**Pin the hash against posthog-node.** Generate a vector fixture from
posthog-node's own implementation and assert `assignVariant` reproduces
it in a unit test. This is what makes the bucketing trustworthy and what
surfaces upstream changes after upgrades:

```typescript
// scripts/generate-bucketing-vectors.ts  (run with: bun scripts/generate-bucketing-vectors.ts)
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const OUTPUT = join(scriptDir, "../src/lib/experiments/bucketing-vectors.json");

// posthog-node does not export FeatureFlagsPoller through its exports
// map, so resolve the internal dist module by path. If an upgrade moves
// it, this fails loudly; that usually accompanies an evaluation change
// worth reviewing.
const require = createRequire(import.meta.url);
const entrypoint = require.resolve("posthog-node");
const internalModule = join(
  dirname(dirname(entrypoint)),
  "extensions/feature-flags/feature-flags.mjs",
);

const { FeatureFlagsPoller } = await import(internalModule);
const evaluator = Object.create(FeatureFlagsPoller.prototype);

const FLAG_SPECS = [
  {
    flagKey: "hero-cta",
    variants: [
      { key: "control", rolloutPercentage: 50 },
      { key: "outcome-led", rolloutPercentage: 50 },
    ],
  },
  {
    flagKey: "vector-asymmetric",
    variants: [
      { key: "control", rolloutPercentage: 70 },
      { key: "variant-b", rolloutPercentage: 20 },
      { key: "variant-c", rolloutPercentage: 10 },
    ],
  },
];

const DISTINCT_IDS = [
  ...Array.from(
    { length: 100 },
    (_, i) => `vector-id-${String(i).padStart(3, "0")}`,
  ),
  "user@example.com",
  "0197a3f2-1111-7abc-9def-000000000001",
];

const fixture = [];
for (const spec of FLAG_SPECS) {
  const flagDefinition = {
    key: spec.flagKey,
    filters: {
      multivariate: {
        variants: spec.variants.map((v) => ({
          key: v.key,
          rollout_percentage: v.rolloutPercentage,
        })),
      },
    },
  };
  const cases = [];
  for (const distinctId of DISTINCT_IDS) {
    const expected = await evaluator.getMatchingVariant(
      flagDefinition,
      distinctId,
    );
    if (typeof expected !== "string") {
      throw new Error(`no variant for ${spec.flagKey}/${distinctId}`);
    }
    cases.push({ distinctId, expected });
  }
  fixture.push({ flagKey: spec.flagKey, variants: spec.variants, cases });
}

writeFileSync(OUTPUT, `${JSON.stringify(fixture, null, 2)}\n`);
console.log(`Wrote vectors to ${OUTPUT}`);
```

```typescript
// src/lib/experiments/bucketing.test.ts (excerpt)
import vectors from "./bucketing-vectors.json";
import { assignVariant } from "./bucketing";

it.each(vectors)("matches posthog-node for $flagKey", ({ flagKey, variants, cases }) => {
  for (const { distinctId, expected } of cases) {
    expect(assignVariant({ flag: flagKey, variants }, distinctId)).toBe(expected);
  }
});
```

After any posthog-node upgrade, regenerate the fixture and rerun this
test before releasing. If the internal module path in the generator no
longer resolves, the package was reorganized; a path change almost
always accompanies an evaluation change worth reviewing, so inspect the
new layout rather than papering over it.

**Guard registry integrity in CI.** Rollouts that do not sum to 100
silently misroute the remainder to control (`assignVariant` falls back
rather than stranding visitors). Catch it with a test rather than a
runtime assertion: a `throw` inside `liveExperiments()` would be
swallowed by the proxy's fail-open catch, silently disabling the
experiment for everyone, which is a worse failure mode than the typo.

```typescript
// src/lib/experiments/registry.test.ts
import { CONTROL_VARIANT, EXPERIMENTS } from "./registry";

const entries = Object.entries(EXPERIMENTS);

it.each(entries)("%s has a control variant", (_name, e) => {
  expect(e.variants.map((v) => v.key)).toContain(CONTROL_VARIANT);
});

it.each(entries)("%s rollouts sum to 100", (_name, e) => {
  expect(e.variants.reduce((s, v) => s + v.rolloutPercentage, 0)).toBe(100);
});

it.each(entries)("%s has unique variant keys", (_name, e) => {
  const keys = e.variants.map((v) => v.key);
  expect(new Set(keys).size).toBe(keys.length);
});
```

**Check registry vs PostHog parity.** A script that diffs the registry
against the live flag config, with optional end-to-end sampling of
PostHog's `/flags` evaluation against your local bucketing:

```typescript
// scripts/check-experiment-parity.ts  (run with: bun scripts/check-experiment-parity.ts [--check-assignments 25])
// Env: POSTHOG_PERSONAL_API_KEY (feature_flag:read scope; local use only,
//      never a build or runtime env), optional POSTHOG_PROJECT_ID
//      (default "@current"), POSTHOG_API_HOST (default us.posthog.com),
//      NEXT_PUBLIC_POSTHOG_KEY + NEXT_PUBLIC_POSTHOG_HOST for sampling.
import { assignVariant } from "../src/lib/experiments/bucketing";
import {
  CONTROL_VARIANT,
  EXPERIMENTS,
  type ExperimentDefinition,
} from "../src/lib/experiments/registry";

const API_HOST = process.env.POSTHOG_API_HOST ?? "https://us.posthog.com";
const PROJECT_ID = process.env.POSTHOG_PROJECT_ID ?? "@current";
const PERSONAL_KEY = process.env.POSTHOG_PERSONAL_API_KEY;

const flagIndex = process.argv.indexOf("--check-assignments");
const samples = flagIndex === -1 ? 0 : Number(process.argv[flagIndex + 1] ?? "25");

if (!PERSONAL_KEY) {
  console.log("POSTHOG_PERSONAL_API_KEY is not set; cannot check parity.");
  process.exit(1);
}

interface RemoteFlag {
  key: string;
  active: boolean;
  deleted: boolean;
  ensure_experience_continuity?: boolean | null;
  filters?: {
    groups?: { properties?: unknown[]; rollout_percentage?: number | null }[];
    multivariate?: { variants?: { key: string; rollout_percentage: number }[] };
  };
}

async function fetchFlag(flagKey: string): Promise<RemoteFlag | null> {
  const url = `${API_HOST}/api/projects/${PROJECT_ID}/feature_flags/?search=${encodeURIComponent(flagKey)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${PERSONAL_KEY}` },
  });
  if (!res.ok) throw new Error(`PostHog API ${res.status} for ${url}`);
  const body = (await res.json()) as { results?: RemoteFlag[] };
  return body.results?.find((f) => f.key === flagKey && !f.deleted) ?? null;
}

function compareFlag(
  name: string,
  local: ExperimentDefinition,
  remote: RemoteFlag,
): string[] {
  const problems: string[] = [];
  if (!remote.active && local.status === "live") {
    problems.push("registry says live but the PostHog flag is inactive");
  }
  if (remote.ensure_experience_continuity) {
    problems.push("experience continuity is ON; incompatible with bootstrapped flags");
  }
  const groups = remote.filters?.groups ?? [];
  if (
    !groups.some(
      (g) => (g.properties ?? []).length === 0 && (g.rollout_percentage ?? 100) === 100,
    )
  ) {
    problems.push("no unconditional 100% release condition");
  }
  const remoteVariants = remote.filters?.multivariate?.variants ?? [];
  if (remoteVariants.length !== local.variants.length) {
    problems.push(
      `variant count differs (registry ${local.variants.length}, PostHog ${remoteVariants.length})`,
    );
  } else {
    local.variants.forEach((lv, i) => {
      const rv = remoteVariants[i];
      if (!rv) return;
      if (rv.key !== lv.key) {
        problems.push(`variant ${i} key differs; order matters for bucketing`);
      } else if (rv.rollout_percentage !== lv.rolloutPercentage) {
        problems.push(`variant "${lv.key}" rollout differs`);
      }
    });
  }
  if (!local.variants.some((v) => v.key === CONTROL_VARIANT)) {
    problems.push(`registry entry ${name} has no "${CONTROL_VARIANT}" variant`);
  }
  return problems;
}

async function checkAssignments(
  local: ExperimentDefinition,
  count: number,
): Promise<string[]> {
  const projectKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!projectKey) return ["--check-assignments requires NEXT_PUBLIC_POSTHOG_KEY"];
  const ingestHost =
    process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";
  const problems: string[] = [];
  for (let i = 0; i < count; i++) {
    const distinctId = `parity-check-${crypto.randomUUID()}`;
    const res = await fetch(`${ingestHost}/flags/?v=2`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: projectKey, distinct_id: distinctId }),
    });
    if (!res.ok) {
      problems.push(`/flags returned ${res.status}`);
      break;
    }
    const body = (await res.json()) as {
      flags?: Record<string, { variant?: string | null }>;
      featureFlags?: Record<string, string | boolean>;
    };
    const remoteVariant =
      body.flags?.[local.flag]?.variant ?? body.featureFlags?.[local.flag];
    const localVariant = assignVariant(local, distinctId);
    if (remoteVariant !== localVariant) {
      problems.push(
        `assignment mismatch for ${distinctId}: local "${localVariant}", PostHog "${String(remoteVariant)}"`,
      );
    }
  }
  return problems;
}

let failures = 0;
for (const [name, experiment] of Object.entries(EXPERIMENTS)) {
  const remote = await fetchFlag(experiment.flag);
  if (!remote) {
    if (experiment.status === "live") {
      console.log(`✗ ${name}: flag missing in PostHog but live in registry`);
      failures++;
    } else {
      console.log(`- ${name}: not in PostHog yet (status off, fine)`);
    }
    continue;
  }
  const problems = compareFlag(name, experiment, remote);
  if (samples > 0) problems.push(...(await checkAssignments(experiment, samples)));
  if (problems.length === 0) {
    console.log(`✓ ${name}: matches the registry`);
  } else {
    for (const p of problems) console.log(`✗ ${name}: ${p}`);
    failures++;
  }
}
process.exit(failures > 0 ? 1 : 0);
```

**Smoke test the deployment** (use a FRESH cookie state; a repeat request
correctly gets no Set-Cookie because assignments are sticky):

```bash
# Fresh visitor: expect Set-Cookie for ph_<key>_posthog AND the
# assignment cookie, with the assigned variant matching your bucketing
curl -sD - -o /dev/null -A "Mozilla/5.0 ..." https://your-site.com/

# Crawler: expect NO Set-Cookie at all
curl -sD - -o /dev/null -A "Mozilla/5.0 (compatible; GPTBot/1.2)" https://your-site.com/

# HTML: the boot script must be a raw inline <script> that appears
# BEFORE the experiment surface's markup, and static pages must still
# serve from the CDN cache (e.g. x-vercel-cache: PRERENDER)
```

**Launch order:** deploy with the registry entry `live` first, verify the
smoke checks, then launch the experiment in PostHog (launching activates
the flag and starts the analysis window), then run
`check-experiment-parity.ts --check-assignments 25` as the final
end-to-end proof.

## Monitoring

Save a SQL insight on the agreement event and watch it for the first 48
hours of each experiment:

```sql
SELECT
  toDate(timestamp) AS day,
  count() AS checks,
  countIf(properties.variants_match = false) AS variant_mismatches,
  countIf(properties.ids_match = false) AS id_mismatches,
  round(100.0 * countIf(properties.variants_match = false) / count(), 2) AS disagreement_pct
FROM events
WHERE event = 'experiment_assignment_check'
  AND properties.flag = '<your-flag>'
GROUP BY day ORDER BY day
```

Suggested gate: if `disagreement_pct` exceeds ~2%, flip the registry
status to `off` and redeploy (instant site-wide revert to control), then
investigate before trusting results. A small residue is expected: it is
the visitor whose posthog-js localStorage identity survived a cookie
wipe, so the SDK keeps its old id while the proxy minted a new one.

Rollback at any time is registry status `off` plus a deploy. Stale
assignment cookies are dropped automatically by the proxy.

## Consent Interplay

The proxy sets cookies before any consent UI resolves, so check the fit
with your consent posture:

- **Collection-by-default (opt-out) sites:** the seeded identity cookie
  is the same cookie posthog-js would set one request later; the
  assignment cookie is functional. Add both to your cookie table.
- **This template's default (`cookieless_mode: "on_reject"` with c15t):**
  variant DELIVERY still works pre-consent (the proxy cookie and boot
  script are independent of posthog-js), but PostHog will not record
  exposure until the visitor accepts. After acceptance posthog-js
  switches to cookie persistence and should adopt the seeded identity;
  verify with the agreement monitor rather than assuming. If your legal
  posture forbids even functional cookies pre-consent, gate
  `applyExperimentAssignments` on the consent cookie and accept that
  pre-consent visitors always see control.
- Opted-out visitors keep a stable variant (consistent UX) and emit no
  events (no data). That is the correct behavior for free.

## Troubleshooting

Every entry below was hit for real while building the reference
implementation.

**Visitors flash control before the variant appears.**
The boot script is not executing during parse. Almost always this means
someone converted the raw `<script>` to `next/script` with
`beforeInteractive`: in the App Router that queues inline scripts on
`self.__next_s` and runs them at framework bootstrap, after first paint.
Check the served HTML: the script must appear as a bare
`<script>(function(){...` before the surface markup, not inside a
`__next_s` push. Also confirm the component is mounted above the surface
in the layout.

**Exposure reports a different variant than visitors see (identity
fork).**
Three known causes, in likelihood order:
1. *Double-encoded cookies.* The serializers must emit PLAIN JSON;
   Next's response cookies and posthog-js both URI-encode at the header
   boundary. If the seeded cookie value contains `%257B` (an encoded
   `%7B`) it was double-encoded, posthog-js cannot parse it, and it
   mints its own id.
2. *Env key drift.* The client bundle inlines `NEXT_PUBLIC_POSTHOG_KEY`
   at build; the proxy reads it at runtime. If the value changes in the
   host's env after a build, the proxy seeds a cookie under one
   project's name while the client looks for another. Symptom: two
   `ph_phc_*_posthog` cookies side by side. Fix: redeploy after env
   changes, then confirm the proxy's Set-Cookie name matches
   `window.posthog.config.token`.
3. *localStorage survivors.* A visitor cleared cookies but kept
   localStorage; posthog-js keeps its old id. Expected at a low rate;
   this is what the agreement monitor quantifies.

**The proxy "sets no cookies" during testing.**
Check your cookie jar before debugging the middleware. A returning
visitor with a valid sticky assignment correctly receives zero
Set-Cookie headers. Test fresh-visitor behavior with a clean jar or
incognito window. (The reference implementation lost an hour to this.)

**Parity check fails with "flag is inactive".**
Expected while the PostHog experiment is a draft; launching the
experiment activates the flag. Only investigate if it persists after
launch.

**Parity check fails with "experience continuity is ON".**
PostHog's experiment wizard enables it by default on the flag it
creates. Turn off "persist flag across authentication steps" on the
flag; it is incompatible with bootstrapped flags and will corrupt
assignment agreement.

**Assignments differ between your bucketing and PostHog.**
Regenerate the vector fixture (`bun scripts/generate-bucketing-vectors.ts`)
and run the bucketing test. If vectors changed after a posthog-node
upgrade, PostHog changed evaluation semantics and the recipe's hash
needs to follow. Also verify variant ORDER in the PostHog UI matches the
registry; the cumulative walk makes order load-bearing.

## Concluding an Experiment

1. Ship the winning variant as plain code (delete the losing markup and
   the CSS gating rules for that experiment).
2. Delete the registry entry. Stale assignment cookies are dropped
   automatically on the next request.
3. Archive the flag and experiment in PostHog.

## Web Vitals Posture

Equal-size variants are what protect CLS: the gate changes which element
paints, never the layout. The boot script is a few hundred bytes of
synchronous parse work with no network access, so FCP and LCP are
unaffected. Keep it that way: never add fetches, imports, or heavy
computation to the boot script.
