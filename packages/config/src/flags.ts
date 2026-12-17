import type { Env } from "./env";

export const FEATURE_NAMES = [
  "socialLogin",
  "organizations",
  "mfa",
  "passkey",
  "mcp",
  "payments",
  "ai",
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];
export type FeatureFlags = Record<FeatureName, boolean>;

export function featureFlags(env: Env): FeatureFlags {
  return {
    socialLogin: env.FEATURE_SOCIAL_LOGIN,
    organizations: env.FEATURE_ORGANIZATIONS,
    mfa: env.FEATURE_MFA,
    passkey: env.FEATURE_PASSKEY,
    mcp: env.FEATURE_MCP,
    payments: env.FEATURE_PAYMENTS,
    ai: env.FEATURE_AI,
  };
}

export function isEnabled(flags: FeatureFlags, name: FeatureName): boolean {
  return flags[name];
}
