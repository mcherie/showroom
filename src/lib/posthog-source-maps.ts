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
