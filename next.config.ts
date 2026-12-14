import { withPostHogConfig } from "@posthog/nextjs-config";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { checkSourceMapUploadAccess } from "./src/lib/posthog-source-maps";

const nextConfig: NextConfig = {
  output: "standalone",
  reactCompiler: true,
  async rewrites() {
    const c15tUrl = process.env.NEXT_PUBLIC_C15T_URL;

    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
      ...(c15tUrl
        ? [
            {
              source: "/api/c15t/:path*",
              destination: `${c15tUrl}/:path*`,
            },
          ]
        : []),
    ];
  },

  // PostHog's trailing-slash API requests and Authentik's URLs (proxied, see src/lib/auth/idp-proxy.ts) need it
  skipTrailingSlashRedirect: true,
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
