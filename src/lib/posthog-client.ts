import { PostHog } from "posthog-node";

/**
 * Creates a PostHog client for server-side analytics tracking
 * Used in Server Actions, API routes, and server components
 */
export default function createPostHogClient() {
  const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!posthogKey && process.env.NODE_ENV === "production") {
    throw new Error("NEXT_PUBLIC_POSTHOG_KEY is not defined");
  }
  return new PostHog(posthogKey ?? "", {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    flushAt: 1,
    flushInterval: 0,
  });
}

/**
 * Helper function for capturing events in Server Actions
 * Automatically adds timestamp to all events
 *
 * @example
 * const posthog = createPostHogClient();
 * captureServerEvent(posthog, "user_signed_up", userId, { plan: "pro" });
 * await posthog.shutdown();
 */
export function captureServerEvent(
  posthogClient: PostHog,
  event: string,
  distinctId: string,
  properties: Record<string, unknown> = {},
) {
  posthogClient.capture({
    event,
    distinctId,
    properties: {
      ...properties,
      timestamp: new Date().toISOString(),
    },
  });
}
