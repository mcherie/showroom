import posthog from "posthog-js";

// Automatically initializes PostHog and captures pageviews
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
if (posthogKey) {
  posthog.init(posthogKey, {
    api_host: "/ingest",
    ui_host: "https://us.posthog.com",
    defaults: "2025-05-24",
    capture_exceptions: true, // Enables Error Tracking
    cookieless_mode: "on_reject", // No cookies until user grants consent via c15t
    debug: process.env.NODE_ENV === "development",
  });
}
