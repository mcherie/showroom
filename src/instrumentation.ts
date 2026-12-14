import { logs } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchLogRecordProcessor,
  LoggerProvider,
} from "@opentelemetry/sdk-logs";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthogHost =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const otlpLogsUrl =
  process.env.POSTHOG_OTLP_LOGS_URL || `${posthogHost}/i/v1/logs`;

// Create LoggerProvider at module scope so it can be exported and flushed in route handlers.
// Uses a no-op setup when the PostHog key is missing (build time / local dev without key).
export const loggerProvider = new LoggerProvider({
  resource: resourceFromAttributes({
    "service.name": "next-template",
    "service.version": process.env.npm_package_version || "0.1.0",
    "deployment.environment":
      process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
    ...(process.env.VERCEL_GIT_COMMIT_SHA && {
      "vcs.revision": process.env.VERCEL_GIT_COMMIT_SHA,
    }),
    ...(process.env.VERCEL_GIT_COMMIT_REF && {
      "vcs.branch": process.env.VERCEL_GIT_COMMIT_REF,
    }),
  }),
  processors: posthogKey
    ? [
        new BatchLogRecordProcessor(
          new OTLPLogExporter({
            url: otlpLogsUrl,
            headers: {
              Authorization: `Bearer ${posthogKey}`,
              "Content-Type": "application/json",
            },
          }),
        ),
      ]
    : [],
});

/**
 * Next.js instrumentation hook for server-side OpenTelemetry logging.
 * Runs once at server startup, sending structured logs to PostHog via their
 * OTLP logs endpoint.
 *
 * Location matters: Next scans exactly one directory for this file, the parent
 * of app/. This project uses src/app, so the hook must stay at
 * src/instrumentation.ts. At the repo root it is never discovered and
 * register() silently never runs. See
 * docs/updates/2026-08-04-instrumentation-hook-src-location.md.
 */
export function register() {
  logs.setGlobalLoggerProvider(loggerProvider);

  if (!posthogKey) {
    // biome-ignore lint/suspicious/noConsole: intentional startup logging
    console.warn(
      "[OpenTelemetry] Log provider registered without exporter - NEXT_PUBLIC_POSTHOG_KEY not set",
    );
    return;
  }

  console.log(`[OpenTelemetry] Log provider initialized → ${otlpLogsUrl}`);
}
