import posthog from "posthog-js";

export interface ClientAnalyticsConfig {
  key?: string;
  host?: string;
}

let started = false;

/** Initialise posthog-js in the browser. Safe to call repeatedly. No-op without a key or window. */
export function initClientAnalytics(config: ClientAnalyticsConfig): typeof posthog | undefined {
  if (typeof window === "undefined" || !config.key) return undefined;
  if (!started) {
    posthog.init(config.key, {
      api_host: config.host ?? "https://us.i.posthog.com",
      capture_pageview: true,
      person_profiles: "identified_only",
    });
    started = true;
  }
  return posthog;
}
