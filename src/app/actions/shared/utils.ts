"use server";

import createPostHogClient from "@/lib/posthog-client";

/**
 * Shared utilities for Server Actions
 * Provides consistent error handling and response patterns
 */

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

/**
 * Wraps a Server Action with error handling
 * Returns a consistent result type for all actions
 * Automatically logs errors to PostHog for tracking
 *
 * @param action - The async function to execute
 * @param distinctId - Optional user ID for tracking (omit for anonymous errors)
 *
 * @example
 * export async function myAction(data: FormData) {
 *   return withActionHandler(async () => {
 *     const result = await doSomething(data);
 *     return result;
 *   });
 * }
 *
 * @example
 * // With user tracking
 * export async function myAction(userId: string, data: FormData) {
 *   return withActionHandler(async () => {
 *     const result = await doSomething(data);
 *     return result;
 *   }, userId);
 * }
 */
export async function withActionHandler<T>(
  action: () => Promise<T>,
  distinctId?: string,
): Promise<ActionResult<T>> {
  try {
    const data = await action();
    return { success: true, data };
  } catch (error) {
    // Log error to PostHog for tracking
    try {
      const posthog = createPostHogClient();

      posthog.capture({
        distinctId: distinctId ?? "anonymous",
        event: "server_action_error",
        properties: {
          error: error instanceof Error ? error.message : "Unknown error",
          stack: error instanceof Error ? error.stack : undefined,
          timestamp: new Date().toISOString(),
          environment: process.env.NODE_ENV,
          vercelEnv: process.env.VERCEL_ENV ?? null,
          ...(distinctId ? {} : { isAnonymous: true }),
        },
      });
      await posthog.shutdown();
    } catch {
      // Silently handle PostHog errors to not interfere with action error handling
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    };
  }
}
