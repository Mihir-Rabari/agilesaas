import { createAuth, defineAuthConfig } from "@agilesaas/auth";
import { signJWT } from "better-auth/plugins";
import { createTestDb } from "@agilesaas/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthenticator, parseScopes } from "../src/authenticate";

const baseURL = "http://localhost:3000";
const resource = `${baseURL}/mcp`;

let authenticate: ReturnType<typeof createAuthenticator>;
let sign: (payload: Record<string, unknown>, expiresAt?: Date) => Promise<string>;
let close: () => Promise<void>;

beforeAll(async () => {
  const t = await createTestDb();
  close = async () => {
    await t.close();
  };
  const auth = createAuth(
    defineAuthConfig(
      { secret: "x".repeat(32), baseURL },
      {
        mcp: {
          loginPage: `${baseURL}/sign-in`,
          consentPage: `${baseURL}/consent`,
          resource,
        },
      },
    ),
    t.db as never,
  );
  // Plugin init seeds oauth resources in the background; wait for it before tests and teardown.
  await auth.$context;
  authenticate = createAuthenticator(auth, resource);
  sign = async (payload, expiresAt) => {
    const context = await auth.$context;
    // Access tokens carry typ "at+jwt", as the OAuth provider issues them.
    return signJWT({ context } as never, {
      header: { typ: "at+jwt" },
      payload: {
        iss: context.baseURL,
        aud: resource,
        azp: "client-1",
        exp: Math.floor((expiresAt ?? new Date(Date.now() + 60_000)).getTime() / 1000),
        ...payload,
      },
    });
  };
});
afterAll(() => close());

const call = (token?: string) =>
  authenticate(
    new Request(resource, token ? { headers: { authorization: `Bearer ${token}` } } : {}),
  );

describe("mcp authenticate", () => {
  it("accepts a valid token and exposes user, client and scopes", async () => {
    const token = await sign({ sub: "user-1", scope: "openid tools:read" });
    expect(await call(token)).toEqual({
      userId: "user-1",
      extra: { clientId: "client-1", scopes: ["openid", "tools:read"] },
    });
  });

  it("rejects a token for another audience", async () => {
    expect(
      await call(await sign({ sub: "user-1", aud: "http://localhost:3000/other" })),
    ).toBeNull();
  });

  it("rejects an expired token", async () => {
    expect(await call(await sign({ sub: "user-1" }, new Date(Date.now() - 120_000)))).toBeNull();
  });

  it("rejects a token without sub", async () => {
    expect(await call(await sign({}))).toBeNull();
  });

  it("rejects a request without an authorization header", async () => {
    expect(await call()).toBeNull();
  });

  it("rejects a garbage token", async () => {
    expect(await call("not-a-jwt")).toBeNull();
  });
});

describe("parseScopes", () => {
  it("drops empty entries and handles a missing claim", () => {
    expect(parseScopes(undefined)).toEqual([]);
    expect(parseScopes("")).toEqual([]);
    expect(parseScopes("a  b ")).toEqual(["a", "b"]);
  });
});
