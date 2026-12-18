import { parseEnv } from "@agilesaas/config";
import type { Database } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { describe, expect, it } from "vitest";
import { authConfigFromEnv, createAuth, defineAuthConfig, enabledPlugins } from "../src";

const base = { BETTER_AUTH_SECRET: "s".repeat(32) };

describe("auth config", () => {
  it("has secure, minimal defaults", () => {
    const c = defineAuthConfig({ secret: "x".repeat(32), baseURL: "http://localhost:3000" });
    expect(c.emailPassword.enabled).toBe(true);
    expect(c.mfa).toBe(false);
    expect(c.mcp).toBe(false);
    expect(c.trustedOrigins).toEqual(["http://localhost:3000"]);
  });

  it("derives from env flags", () => {
    const env = parseEnv({
      ...base,
      FEATURE_MFA: "true",
      FEATURE_PASSKEY: "true",
      FEATURE_ORGANIZATIONS: "true",
      FEATURE_SOCIAL_LOGIN: "true",
      FEATURE_MCP: "true",
      GOOGLE_CLIENT_ID: "gid",
      GOOGLE_CLIENT_SECRET: "gsecret",
      GITHUB_CLIENT_ID: "only-id",
    });
    const c = authConfigFromEnv(env);
    expect(c.socialProviders.google).toEqual({ clientId: "gid", clientSecret: "gsecret" });
    expect(c.socialProviders.github).toBeUndefined();
    expect(enabledPlugins(c)).toEqual(["organization", "two-factor", "passkey", "mcp"]);
  });

  it("ignores social credentials when the flag is off", () => {
    const env = parseEnv({ ...base, GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" });
    expect(authConfigFromEnv(env).socialProviders).toEqual({});
  });

  it("allows per-product overrides", () => {
    const c = authConfigFromEnv(parseEnv(base), { appName: "Acme", organizations: false });
    expect(c.appName).toBe("Acme");
    expect(enabledPlugins(c)).toEqual([]);
  });
});

describe("createAuth", () => {
  it("builds an auth instance with plugin endpoints (no DB connection needed)", () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
      {
        mfa: true,
        passkey: true,
        mcp: {
          loginPage: "http://localhost:3000/sign-in",
          consentPage: "http://localhost:3000/consent",
          resource: "http://localhost:3000/mcp",
        },
      },
    );
    const auth = createAuth(config, {} as Database);
    expect(typeof auth.handler).toBe("function");
    expect(typeof auth.api.oauth2Consent).toBe("function");
    expect(typeof auth.api.getJwks).toBe("function");
    expect(typeof auth.api.createOrganization).toBe("function");
  });

  it("applies a cookie prefix and can disable sign-up (used by the admin app)", () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3001" },
      {
        cookiePrefix: "agilesaas-admin",
        emailPassword: { enabled: true, requireEmailVerification: false, disableSignUp: true },
      },
    );
    const auth = createAuth(config, {} as Database);
    expect(auth.options.advanced?.cookiePrefix).toBe("agilesaas-admin");
    expect(auth.options.emailAndPassword?.disableSignUp).toBe(true);
  });

  it("keeps the session cookie cache disabled (admin MFA checks do not rely on a cached session)", () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
      { mfa: true },
    );
    const auth = createAuth(config, {} as Database);
    expect(auth.options.session?.cookieCache?.enabled).toBe(false);
  });

  it("disables the jwt plugin /token route when MCP is on", () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
      {
        mcp: {
          loginPage: "http://localhost:3000/sign-in",
          consentPage: "http://localhost:3000/consent",
          resource: "http://localhost:3000/mcp",
        },
      },
    );
    const auth = createAuth(config, {} as Database);
    expect(auth.options.disabledPaths).toEqual(["/token"]);
  });

  it("answers 404 on the jwt /token route over HTTP", async () => {
    const t = await createTestDb();
    try {
      const config = defineAuthConfig(
        { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
        {
          mcp: {
            loginPage: "http://localhost:3000/sign-in",
            consentPage: "http://localhost:3000/consent",
            resource: "http://localhost:3000/mcp",
          },
        },
      );
      const auth = createAuth(config, t.db as unknown as Database);
      const res = await auth.handler(new Request("http://localhost:3000/api/auth/token"));
      expect(res.status).toBe(404);
      const jwks = await auth.handler(new Request("http://localhost:3000/api/auth/jwks"));
      expect(jwks.status).toBe(200);
    } finally {
      await t.close();
    }
  }, 30_000);
});
