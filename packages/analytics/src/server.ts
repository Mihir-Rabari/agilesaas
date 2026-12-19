import { PostHog } from "posthog-node";

export interface AnalyticsServer {
  capture(distinctId: string, event: string, properties?: Record<string, unknown>): void;
  identify(distinctId: string, properties?: Record<string, unknown>): void;
  shutdown(): Promise<void>;
}

export interface ServerAnalyticsConfig {
  key?: string;
  host?: string;
}

class NoopAnalytics implements AnalyticsServer {
  capture() {}
  identify() {}
  async shutdown() {}
}

/** PostHog server client. Returns a no-op implementation when no key is configured. */
export function createServerAnalytics(config: ServerAnalyticsConfig): AnalyticsServer {
  if (!config.key) return new NoopAnalytics();
  const ph = new PostHog(config.key, { host: config.host, flushAt: 20, flushInterval: 10_000 });
  return {
    capture: (distinctId, event, properties) => ph.capture({ distinctId, event, properties }),
    identify: (distinctId, properties) => ph.identify({ distinctId, properties }),
    shutdown: () => ph.shutdown(),
  };
}
