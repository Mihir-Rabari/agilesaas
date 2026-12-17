"use client";

import { useEffect, type ReactNode } from "react";
import { initClientAnalytics } from "@agilesaas/analytics/client";

/** Starts PostHog in the browser when NEXT_PUBLIC_POSTHOG_KEY is set. */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    initClientAnalytics({
      key: process.env.NEXT_PUBLIC_POSTHOG_KEY,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    });
  }, []);
  return <>{children}</>;
}
