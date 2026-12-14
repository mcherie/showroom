"use client";

import {
  ConsentManagerDialog,
  ConsentManagerProvider,
  CookieBanner,
} from "@c15t/nextjs";
import { ConsentManagerCallbacks } from "@c15t/nextjs/client";
import posthog from "posthog-js";
import type { ReactNode } from "react";

const c15tUrl = process.env.NEXT_PUBLIC_C15T_URL;

export default function ConsentManager({ children }: { children: ReactNode }) {
  return (
    <ConsentManagerProvider
      options={{
        ...(c15tUrl
          ? { mode: "c15t" as const, backendURL: "/api/c15t" }
          : { mode: "offline" as const }),
        consentCategories: ["necessary", "measurement"],
      }}
    >
      <ConsentManagerCallbacks
        callbacks={{
          onConsentSet({ preferences }) {
            if (preferences.measurement) {
              posthog.opt_in_capturing();
            } else {
              posthog.opt_out_capturing();
            }
          },
        }}
      />
      <CookieBanner />
      <ConsentManagerDialog />
      {children}
    </ConsentManagerProvider>
  );
}
