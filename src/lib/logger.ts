/**
 * Structured logging utility with OpenTelemetry integration
 *
 * - Emits logs to PostHog via OpenTelemetry in all environments
 * - Also writes to console in development for local DX
 * - Accepts optional structured attributes as second argument
 * - Works gracefully as console-only if OTel provider isn't initialized
 *
 * Uses loggerProvider.getLogger() directly (not the global API) to avoid
 * module duplication issues with multiple @opentelemetry/api-logs versions.
 */

import type { AnyValue } from "@opentelemetry/api-logs";
import { SeverityNumber } from "@opentelemetry/api-logs";

/** Valid attribute value types for OpenTelemetry log records */
type LogAttributeValue = AnyValue;

/** Structured attributes for log records */
export interface LogAttributes {
  /** Feature area (e.g., "sync", "ai", "auth") */
  feature?: string;
  /** Specific action being logged */
  action?: string;
  /** User ID if available */
  userId?: string;
  /** Organization ID if available */
  orgId?: string;
  /** Additional custom attributes */
  [key: string]: LogAttributeValue;
}

const LOGGER_NAME = "next-template";

/**
 * Lazily resolve the logger from the instrumentation provider.
 * Dynamic import avoids build/client-side errors; result is cached.
 */
let cachedLogger: ReturnType<
  Awaited<typeof import("../instrumentation")>["loggerProvider"]["getLogger"]
> | null = null;

function getOtelLogger() {
  if (cachedLogger) return cachedLogger;
  try {
    // Use require() for synchronous access — instrumentation.ts is server-only
    // and already loaded by Next.js before any route handler runs.
    const mod =
      typeof require !== "undefined" ? require("../instrumentation") : null;
    if (mod?.loggerProvider) {
      cachedLogger = mod.loggerProvider.getLogger(LOGGER_NAME);
      return cachedLogger;
    }
  } catch {
    // Not available (client-side or build)
  }
  return null;
}

/**
 * Emit an OpenTelemetry log record with the given severity.
 */
function emitLogRecord(
  severityNumber: SeverityNumber,
  severityText: string,
  message: string,
  attributes?: LogAttributes,
) {
  const logger = getOtelLogger();
  if (logger) {
    logger.emit({
      severityNumber,
      severityText,
      body: message,
      attributes,
    });
  }
}

/**
 * Format arguments into a single log message string.
 * Handles objects, arrays, and primitives gracefully.
 */
function formatMessage(args: unknown[]): string {
  return args
    .map((arg) => {
      if (typeof arg === "string") return arg;
      if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    })
    .join(" ");
}

/**
 * Log an info-level message.
 *
 * @param args - Message parts (will be joined with spaces)
 * @param attributes - Optional structured attributes for the log record
 *
 * @example
 * log("[sync] Processing item", { feature: "sync", userId: "abc123" });
 */
export function log(...args: [...unknown[], LogAttributes] | unknown[]): void {
  // Check if last argument is attributes object
  const lastArg = args[args.length - 1];
  const hasAttributes =
    lastArg !== null &&
    typeof lastArg === "object" &&
    !Array.isArray(lastArg) &&
    !(lastArg instanceof Error) &&
    args.length > 1;

  const attributes = hasAttributes ? (lastArg as LogAttributes) : undefined;
  const messageArgs = hasAttributes ? args.slice(0, -1) : args;
  const message = formatMessage(messageArgs);

  // Emit to OpenTelemetry (works in all environments if provider is initialized)
  emitLogRecord(SeverityNumber.INFO, "INFO", message, attributes);

  // Also write to console in development
  if (process.env.NODE_ENV !== "production") {
    console.log(...messageArgs);
  }
}

/**
 * Log a warning-level message.
 *
 * @param args - Message parts (will be joined with spaces)
 * @param attributes - Optional structured attributes for the log record
 *
 * @example
 * warn("[sync] Retry attempt", { feature: "sync", action: "retry", attempt: 3 });
 */
export function warn(...args: [...unknown[], LogAttributes] | unknown[]): void {
  const lastArg = args[args.length - 1];
  const hasAttributes =
    lastArg !== null &&
    typeof lastArg === "object" &&
    !Array.isArray(lastArg) &&
    !(lastArg instanceof Error) &&
    args.length > 1;

  const attributes = hasAttributes ? (lastArg as LogAttributes) : undefined;
  const messageArgs = hasAttributes ? args.slice(0, -1) : args;
  const message = formatMessage(messageArgs);

  emitLogRecord(SeverityNumber.WARN, "WARN", message, attributes);

  if (process.env.NODE_ENV !== "production") {
    // biome-ignore lint/suspicious/noConsole: intentional logger utility
    console.warn(...messageArgs);
  }
}

/**
 * Log an error-level message.
 *
 * @param args - Message parts (will be joined with spaces)
 * @param attributes - Optional structured attributes for the log record
 *
 * @example
 * error("[sync] Failed permanently", errorObj, { feature: "sync", action: "failed" });
 */
export function error(
  ...args: [...unknown[], LogAttributes] | unknown[]
): void {
  const lastArg = args[args.length - 1];
  const hasAttributes =
    lastArg !== null &&
    typeof lastArg === "object" &&
    !Array.isArray(lastArg) &&
    !(lastArg instanceof Error) &&
    args.length > 1;

  const attributes = hasAttributes ? (lastArg as LogAttributes) : undefined;
  const messageArgs = hasAttributes ? args.slice(0, -1) : args;
  const message = formatMessage(messageArgs);

  emitLogRecord(SeverityNumber.ERROR, "ERROR", message, attributes);

  if (process.env.NODE_ENV !== "production") {
    // biome-ignore lint/suspicious/noConsole: intentional logger utility
    console.error(...messageArgs);
  }
}

/**
 * Flush all pending log records to the backend.
 *
 * Call this in Route Handlers and Server Actions before the response completes
 * to ensure logs aren't dropped due to batching in serverless environments.
 *
 * Recommended pattern with Next.js `after()`:
 * ```ts
 * import { after } from "next/server";
 * import { flushLogs } from "@/lib/logger";
 *
 * export async function myServerAction() {
 *   // ... do work ...
 *   after(flushLogs);
 *   return result;
 * }
 * ```
 */
export async function flushLogs(): Promise<void> {
  try {
    const { loggerProvider } = await import("../instrumentation");
    await loggerProvider.forceFlush();
  } catch {
    // Silently ignore if provider isn't available (build or client-side)
  }
}
