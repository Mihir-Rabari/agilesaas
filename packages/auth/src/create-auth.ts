import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt, organization, twoFactor } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { passkey } from "@better-auth/passkey";
import { DEFAULT_MCP_SCOPES } from "@agilesaas/config";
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
  if (config.mcp) {
    if (config.mcp.fetchClientMetadataResource && process.env.NODE_ENV === "production") {
      throw new Error(
        "AuthConfig.mcp.fetchClientMetadataResource is test only and cannot be set when NODE_ENV is production",
      );
    }
    // The MCP plugin is the OAuth 2.1 provider. Access tokens are JWTs signed by the jwt plugin,
    // bound to `resource`. Clients identify themselves with Client ID Metadata Documents, and
    // dynamic client registration stays off.
    plugins.push(
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: config.mcp.loginPage,
        consentPage: config.mcp.consentPage,
        resource: config.mcp.resource,
        scopes: config.mcp.scopes ?? [...DEFAULT_MCP_SCOPES],
        // Strict replay handling: a reused refresh token revokes the family.
        refreshTokenReuseInterval: 0,
      }),
      cimd({
        fetchClientMetadataResource:
          config.mcp.fetchClientMetadataResource ?? fetchClientMetadataResource,
        metadataProfile: "mcp-2026-07-28",
      }),
    );
  }

  return betterAuth({
    appName: config.appName,
    secret: config.secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins,
    // The jwt plugin's /token route would hand session JWTs signed with the access token key.
    ...(config.mcp ? { disabledPaths: ["/token"] } : {}),
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: config.emailPassword.enabled,
      requireEmailVerification: config.emailPassword.requireEmailVerification,
      disableSignUp: config.emailPassword.disableSignUp ?? false,
    },
    socialProviders: config.socialProviders,
    // Keep the session cookie cache off. The admin app re-reads MFA state from the database
    // and a test pins this setting.
    session: { cookieCache: { enabled: false } },
    ...(config.cookiePrefix ? { advanced: { cookiePrefix: config.cookiePrefix } } : {}),
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
