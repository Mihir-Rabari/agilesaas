import { parseEnv } from "@agilesaas/config";
import { schema, type Database } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { authConfigFromEnv, createAuth, defineAuthConfig, enabledPlugins } from "../src";

const base = { BETTER_AUTH_SECRET: "s".repeat(32) };

// One PGlite per file. PGlite startup is slow on small CI runners, hence the generous timeout.
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(async () => {
  await t?.close();
});

/**
 * Build an auth instance and wait for plugin init to finish. The oauth-provider seeds its
 * resources during init, so awaiting `$context` guarantees no background query is left running
 * when the database closes.
 */
async function build(config: Parameters<typeof createAuth>[0]) {
  const auth = createAuth(config, t.db as unknown as Database);
  await auth.$context;
  return auth;
}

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
  it("builds an auth instance with plugin endpoints", async () => {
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
    const auth = await build(config);
    expect(typeof auth.handler).toBe("function");
    expect(typeof auth.api.oauth2Consent).toBe("function");
    expect(typeof auth.api.getJwks).toBe("function");
    expect(typeof auth.api.createOrganization).toBe("function");
  });

  it("applies a cookie prefix and can disable sign-up (used by the admin app)", async () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3001" },
      {
        cookiePrefix: "agilesaas-admin",
        emailPassword: { enabled: true, requireEmailVerification: false, disableSignUp: true },
      },
    );
    const auth = await build(config);
    expect(auth.options.advanced?.cookiePrefix).toBe("agilesaas-admin");
    expect(auth.options.emailAndPassword?.disableSignUp).toBe(true);
  });

  it("keeps the session cookie cache disabled (admin MFA checks do not rely on a cached session)", async () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
      { mfa: true },
    );
    const auth = await build(config);
    expect(auth.options.session?.cookieCache?.enabled).toBe(false);
  });

  it("disables the jwt plugin /token route when MCP is on", async () => {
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
    const auth = await build(config);
    expect(auth.options.disabledPaths).toEqual(["/token"]);
  });

  it("answers 404 on the jwt /token route over HTTP", async () => {
    {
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
      const auth = await build(config);
      const res = await auth.handler(new Request("http://localhost:3000/api/auth/token"));
      expect(res.status).toBe(404);
      const jwks = await auth.handler(new Request("http://localhost:3000/api/auth/jwks"));
      expect(jwks.status).toBe(200);
    }
  });

  it("refuses the injected CIMD transport when NODE_ENV is production", () => {
    const config = defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
      {
        mcp: {
          loginPage: "http://localhost:3000/sign-in",
          consentPage: "http://localhost:3000/consent",
          resource: "http://localhost:3000/mcp",
          fetchClientMetadataResource: async () => new Response("{}"),
        },
      },
    );
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(() => createAuth(config, t.db as unknown as Database)).toThrow(/test only/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("email verification and role", () => {
  const sent: { email: string; url: string }[] = [];
  let auth: Awaited<ReturnType<typeof build>>;
  beforeAll(async () => {
    auth = await build(
      defineAuthConfig(
        { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
        {
          mfa: true,
          emailPassword: { enabled: true, requireEmailVerification: true },
          sendVerificationEmail: async ({ user, url }) => {
            sent.push({ email: user.email, url });
          },
        },
      ),
    );
  }, 60_000);

  it("sends a verification link on sign-up and does not start a session", async () => {
    const res = await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.com", password: "correct horse battery" },
    });
    expect(res.token).toBeNull();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ email: "ada@example.com" });
    expect(sent[0]?.url).toContain("/verify-email?token=");
  });

  it("refuses password sign-in until the email is verified", async () => {
    await expect(
      auth.api.signInEmail({
        body: { email: "ada@example.com", password: "correct horse battery" },
      }),
    ).rejects.toMatchObject({ status: "FORBIDDEN" });
  });

  it("does not let a caller choose the role at sign-up", async () => {
    let created = true;
    try {
      await auth.api.signUpEmail({
        body: {
          name: "Eve",
          email: "eve@example.com",
          password: "correct horse battery",
          role: "admin",
        } as never,
      });
    } catch {
      created = false;
    }
    if (created) {
      const [row] = await t.db
        .select()
        .from(schema.user)
        .where(eq(schema.user.email, "eve@example.com"));
      expect(row?.role).toBe("user");
    } else {
      const rows = await t.db
        .select()
        .from(schema.user)
        .where(eq(schema.user.email, "eve@example.com"));
      expect(rows.every((r) => r.role === "user")).toBe(true);
    }
  });

  it("does not let a signed-in user change the role with update-user", async () => {
    await t.db
      .update(schema.user)
      .set({ emailVerified: true })
      .where(eq(schema.user.email, "ada@example.com"));
    const signIn = await auth.api.signInEmail({
      body: { email: "ada@example.com", password: "correct horse battery" },
      returnHeaders: true,
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const headers = new Headers({ cookie });
    await auth.api
      .updateUser({ headers, body: { name: "Ada L", role: "admin" } as never })
      .catch(() => undefined);
    const [row] = await t.db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "ada@example.com"));
    expect(row?.role).toBe("user");
  });

  it("refuses to enable two-factor for an unverified session", async () => {
    // Verified at sign-in time, then flipped back to simulate a session that predates a change.
    const signIn = await auth.api.signInEmail({
      body: { email: "ada@example.com", password: "correct horse battery" },
      returnHeaders: true,
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    await t.db
      .update(schema.user)
      .set({ emailVerified: false })
      .where(eq(schema.user.email, "ada@example.com"));
    await expect(
      auth.api.enableTwoFactor({
        headers: new Headers({ cookie }),
        body: { password: "correct horse battery" },
      }),
    ).rejects.toMatchObject({ status: "FORBIDDEN" });
  });
});

describe("personal organization", () => {
  it("creates an owned organization at sign-up", async () => {
    const auth = await build(
      defineAuthConfig({ secret: "x".repeat(32), baseURL: "http://localhost:3000" }),
    );
    const res = await auth.api.signUpEmail({
      body: { name: "Org Owner", email: "owner@x.test", password: "correct horse battery" },
    });
    const rows = await t.db
      .select()
      .from(schema.member)
      .where(eq(schema.member.userId, res.user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: "owner" });
  });
});
