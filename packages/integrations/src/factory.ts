import { ComposioProvider } from "./composio";
import type { IntegrationProvider } from "./types";

/** Env-driven selection. Returns undefined when no provider is configured. */
export function createIntegrationProvider(env: {
  COMPOSIO_API_KEY?: string;
}): IntegrationProvider | undefined {
  return env.COMPOSIO_API_KEY ? new ComposioProvider({ apiKey: env.COMPOSIO_API_KEY }) : undefined;
}
