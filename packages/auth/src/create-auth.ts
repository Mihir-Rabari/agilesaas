import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { mcp, organization, twoFactor } from "better-auth/plugins";
import { passkey } from "better-auth/plugins/passkey";
import { schema, type Database } from "@agilesaas/db";
import type { AuthConfig } from "./config";

/** Plugin ids enabled for a config. Exposed so apps and tests can inspect the setup. */
export function enabledPlugins(config: AuthConfig): string[] {
  const ids: string[] = [];
  if (config.organizations) ids.push("organization");
  if (config.mfa) ids.push("two-factor");
  if (config.passkey) ids.push("passkey");
  if (config.mcp) ids.push("mcp");
  return ids;
}

export function createAuth(config: AuthConfig, db: Database) {
  const plugins = [];
  if (config.organizations) plugins.push(organization());
  if (config.mfa) plugins.push(twoFactor({ issuer: config.appName }));
  if (config.passkey) {
    plugins.push(
      passkey({
        rpID: new URL(config.baseURL).hostname,
        rpName: config.appName,
        origin: config.baseURL,
      }),
    );
  }
  if (config.mcp) plugins.push(mcp({ loginPage: config.mcp.loginPage }));

  return betterAuth({
    appName: config.appName,
    secret: config.secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: config.emailPassword.enabled,
      requireEmailVerification: config.emailPassword.requireEmailVerification,
      disableSignUp: config.emailPassword.disableSignUp ?? false,
    },
    socialProviders: config.socialProviders,
    // Keep the session cookie cache off. better-auth < 1.4.9 can treat a session as fully
    // authenticated before the second factor completes when it is on (GHSA-xg6x-h9c9-2m83).
    // The audit ignore for that advisory depends on this staying disabled.
    session: { cookieCache: { enabled: false } },
    ...(config.cookiePrefix ? { advanced: { cookiePrefix: config.cookiePrefix } } : {}),
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
