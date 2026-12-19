import type { Env } from "@agilesaas/config";
import { authConfigFromEnv } from "@agilesaas/auth";

/** Social providers that are both enabled and fully configured. */
export function configuredSocialProviders(env: Env): ("google" | "github")[] {
  const { socialProviders } = authConfigFromEnv(env);
  return (["google", "github"] as const).filter((p) => Boolean(socialProviders[p]));
}
