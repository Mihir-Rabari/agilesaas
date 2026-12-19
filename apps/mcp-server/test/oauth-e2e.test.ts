import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { TOOL_SCOPES, ToolRegistry, defineTool, registerExampleTools } from "@agilesaas/ai";
import { createAuth, defineAuthConfig } from "@agilesaas/auth";
import { oauthClient } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { toNodeHandler } from "better-auth/node";
import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
  randomUUID,
  sign,
} from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuthenticator } from "../src/authenticate";
import { createMcpHttpServer } from "../src/http";

// A CIMD client id must be an https URL on a public host, so the metadata fetch is routed to a
// local server through the injected transport. Everything else runs for real: PGlite, the
// Better Auth OAuth provider, sign-up, authorize with PKCE, consent, token and the /mcp server.
const CLIENT_ID = "https://client.example.com/oauth/metadata.json";
const REDIRECT_URI = "http://127.0.0.1:8976/callback";

let server: Server;
let metadataServer: Server;
let origin: string;
let resource: string;
let closeDb: () => Promise<void>;
let readClients: () => Promise<{ clientId: string; name: string | null; redirectUris: string[] }[]>;
let metadataFetches = 0;
let cookie = "";

const b64url = (b: Buffer) => b.toString("base64url");

function pkce() {
  const verifier = b64url(randomBytes(32));
  return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) };
}

async function authorize(scope: string, challenge: string, extra: Record<string, string> = {}) {
  const url = new URL(`${origin}/api/auth/oauth2/authorize`);
  const params: Record<string, string> = {
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope,
    state: "st-1",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource,
    ...extra,
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return fetch(url, { redirect: "manual", headers: { cookie } });
}

/**
 * The provider answers a non-navigational fetch with JSON `{ redirect: true, url }` and a browser
 * navigation with a 302. Accept both and return the target.
 */
async function redirectOf(res: Response): Promise<string> {
  if (res.status === 302) return res.headers.get("location") ?? "";
  expect(res.status).toBe(200);
  const body = (await res.json()) as { redirect?: boolean; url?: string };
  expect(body.redirect).toBe(true);
  return body.url ?? "";
}

/** Run authorize (and consent when the provider asks for it) and return the authorization code. */
async function obtainCode(scope: string, challenge: string) {
  const res = await authorize(scope, challenge);
  const next = new URL(await redirectOf(res), origin);
  let url: string;
  if (next.pathname === "/consent") {
    expect(next.searchParams.get("client_id")).toBe(CLIENT_ID);
    const consent = await fetch(`${origin}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin },
      body: JSON.stringify({ accept: true, oauth_query: next.search.replace(/^\?/, "") }),
    });
    expect(consent.status).toBe(200);
    url = ((await consent.json()) as { url: string }).url;
  } else {
    // Consent for this client and these scopes was already recorded, so the provider skips it.
    url = next.toString();
  }
  const callback = new URL(url);
  expect(`${callback.origin}${callback.pathname}`).toBe(REDIRECT_URI);
  expect(callback.searchParams.get("state")).toBe("st-1");
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();
  return code as string;
}

async function exchange(code: string, verifier: string, extra: Record<string, string> = {}) {
  return fetch(`${origin}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT_URI,
      resource,
      ...extra,
    }),
  });
}

async function mcpClient(token: string) {
  const client = new Client({ name: "e2e", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

async function issueToken(scope: string) {
  const { verifier, challenge } = pkce();
  const code = await obtainCode(scope, challenge);
  const res = await exchange(code, verifier);
  expect(res.status).toBe(200);
  return (await res.json()) as { access_token: string; token_type: string; scope?: string };
}

/** Builds an ES256 DPoP proof (RFC 9449) for one request. */
function dpopProof(
  keys: { publicKey: KeyObject; privateKey: KeyObject },
  method: string,
  url: string,
  accessToken?: string,
) {
  const jwk = keys.publicKey.export({ format: "jwk" });
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const input = `${enc({ typ: "dpop+jwt", alg: "ES256", jwk })}.${enc({
    htm: method,
    htu: url,
    iat: Math.floor(Date.now() / 1000),
    jti: randomUUID(),
    ...(accessToken ? { ath: createHash("sha256").update(accessToken).digest("base64url") } : {}),
  })}`;
  const sig = sign("sha256", Buffer.from(input), {
    key: keys.privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `${input}.${sig.toString("base64url")}`;
}

beforeAll(async () => {
  metadataServer = createServer((req, res) => {
    metadataFetches += 1;
    if (req.url !== "/oauth/metadata.json") return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        client_id: CLIENT_ID,
        client_name: "E2E Client",
        redirect_uris: [REDIRECT_URI],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    );
  });
  await new Promise<void>((r) => metadataServer.listen(0, "127.0.0.1", r));
  const metadataPort = (metadataServer.address() as AddressInfo).port;

  // Reserve a free port so the auth baseURL (and token audience) is known up front.
  const probe = createServer();
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
  const port = (probe.address() as AddressInfo).port;
  await new Promise((r) => probe.close(r));
  origin = `http://127.0.0.1:${port}`;
  resource = `${origin}/mcp`;

  const t = await createTestDb();
  // The web consent page reads this stored record (see apps/web/src/lib/consent.ts).
  readClients = () =>
    t.db
      .select({
        clientId: oauthClient.clientId,
        name: oauthClient.name,
        redirectUris: oauthClient.redirectUris,
      })
      .from(oauthClient);
  closeDb = async () => {
    await t.close();
  };
  const auth = createAuth(
    defineAuthConfig(
      { secret: "x".repeat(32), baseURL: origin },
      {
        mcp: {
          loginPage: `${origin}/sign-in`,
          consentPage: `${origin}/consent`,
          resource,
          fetchClientMetadataResource: async (url, init) => {
            const u = new URL(url instanceof Request ? url.url : url);
            return fetch(`http://127.0.0.1:${metadataPort}${u.pathname}`, init);
          },
        },
      },
    ),
    t.db as never,
  );
  const authNode = toNodeHandler(auth);
  server = createMcpHttpServer({
    registry: registerExampleTools(new ToolRegistry()).register(
      defineTool({
        name: "save_note",
        description: "Mutating tool that needs tools:write",
        schema: z.object({}),
        requiredScope: TOOL_SCOPES.write,
        execute: () => ({ saved: true }),
      }),
    ),
    baseUrl: origin,
    authenticate: createAuthenticator(auth, resource),
    async routes(req, res) {
      const path = new URL(req.url ?? "/", "http://x").pathname;
      if (path.startsWith("/api/auth/") || path.startsWith("/.well-known/")) {
        await authNode(req, res);
        return true;
      }
      return false;
    },
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));

  const signUp = await fetch(`${origin}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      email: "e2e@example.com",
      password: "correct-horse-battery",
      name: "E2E",
    }),
  });
  expect(signUp.status).toBe(200);
  cookie = signUp.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  expect(cookie).toContain("session_token");
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await new Promise((r) => metadataServer.close(r));
  await closeDb();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("oauth + mcp end to end", () => {
  it("advertises the protected resource and the authorization server", async () => {
    const res = await fetch(`${origin}/.well-known/oauth-authorization-server/api/auth`);
    expect(res.status).toBe(200);
    const meta = (await res.json()) as {
      authorization_endpoint: string;
      scopes_supported: string[];
    };
    expect(meta.authorization_endpoint).toContain("/oauth2/authorize");
    expect(meta.scopes_supported).toEqual(expect.arrayContaining(["tools:read", "tools:write"]));
  });

  it("sends an unauthenticated authorize request to the login page", async () => {
    const { challenge } = pkce();
    const saved = cookie;
    cookie = "";
    const res = await authorize("openid tools:read", challenge);
    cookie = saved;
    expect(new URL(await redirectOf(res), origin).pathname).toBe("/sign-in");
  });

  it("completes CIMD fetch, authorize (PKCE), consent and token, then calls tools", async () => {
    const token = await issueToken("openid tools:read tools:write");
    expect(metadataFetches).toBeGreaterThan(0);
    // The CIMD client is stored with the name and redirect URIs from its metadata document.
    expect(await readClients()).toEqual([
      { clientId: CLIENT_ID, name: "E2E Client", redirectUris: [REDIRECT_URI] },
    ]);
    expect(token.token_type.toLowerCase()).toBe("bearer");
    // A JWT, not an opaque token: three dot separated segments.
    expect(token.access_token.split(".")).toHaveLength(3);
    const claims = JSON.parse(
      Buffer.from(token.access_token.split(".")[1] as string, "base64url").toString("utf8"),
    ) as { aud: string | string[]; azp: string; scope: string; sub: string };
    expect([claims.aud].flat()).toContain(resource);
    expect(claims.azp).toBe(CLIENT_ID);
    expect(claims.scope.split(" ")).toEqual(expect.arrayContaining(["tools:read", "tools:write"]));

    const client = await mcpClient(token.access_token);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toEqual(
        expect.arrayContaining(["get_current_time", "add_numbers"]),
      );
      const sum = await client.callTool({ name: "add_numbers", arguments: { a: 2, b: 3 } });
      expect(sum.isError).toBeFalsy();
      expect(JSON.stringify(sum.content)).toContain("5");
      const save = await client.callTool({ name: "save_note", arguments: {} });
      expect(save.isError).toBeFalsy();
    } finally {
      await client.close();
    }
  });

  it("enforces tool scopes for a token granted only tools:read", async () => {
    const token = await issueToken("openid tools:read");
    const client = await mcpClient(token.access_token);
    try {
      const time = await client.callTool({ name: "get_current_time", arguments: {} });
      expect(time.isError).toBeFalsy();
      const sum = await client.callTool({ name: "add_numbers", arguments: { a: 1, b: 1 } });
      expect(sum.isError).toBeFalsy();
      const save = await client.callTool({ name: "save_note", arguments: {} });
      expect(save.isError).toBe(true);
    } finally {
      await client.close();
    }
  });

  it("rejects /mcp calls with a tampered token and with no token", async () => {
    const token = await issueToken("openid tools:read");
    const [h, p, s] = token.access_token.split(".") as [string, string, string];
    const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    const forged = [
      h,
      Buffer.from(JSON.stringify({ ...payload, scope: "tools:read tools:write" })).toString(
        "base64url",
      ),
      s,
    ].join(".");
    for (const bearer of [forged, "garbage"]) {
      const res = await fetch(resource, {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: "{}",
      });
      expect(res.status).toBe(401);
    }
    const anon = await fetch(resource, { method: "POST", body: "{}" });
    expect(anon.status).toBe(401);
  });

  it("rejects a token request with the wrong PKCE verifier", async () => {
    const { challenge } = pkce();
    const code = await obtainCode("openid tools:read", challenge);
    const res = await exchange(code, b64url(randomBytes(32)));
    expect(res.status).toBe(400);
  });

  it("does not issue a code for an unregistered redirect uri", async () => {
    const { challenge } = pkce();
    const res = await authorize("openid tools:read", challenge, {
      redirect_uri: "http://127.0.0.1:1/evil",
    });
    // A fetch without navigation headers gets a JSON redirect instruction with status 200.
    expect(res.status).toBe(200);
    const location = await redirectOf(res);
    expect(location).toContain("error=");
    expect(location).not.toContain("code=");
    expect(location).not.toContain("127.0.0.1:1/evil");
  });

  it("answers 401 once the access token has expired", async () => {
    const token = await issueToken("openid tools:read");
    const call = () =>
      fetch(resource, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token.access_token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
    // Control: the same token is accepted now.
    expect((await call()).status).not.toBe(401);
    const claims = JSON.parse(
      Buffer.from(token.access_token.split(".")[1] as string, "base64url").toString("utf8"),
    ) as { exp: number };
    // Move only the clock (the server runs in this process) past `exp`.
    vi.useFakeTimers({ toFake: ["Date"], now: (claims.exp + 60) * 1000 });
    expect((await call()).status).toBe(401);
  });

  it("lets a tools:write only grant call write tools but not read tools", async () => {
    // Scopes are independent: tools:write does not imply tools:read (docs/security.md).
    const token = await issueToken("openid tools:write");
    const client = await mcpClient(token.access_token);
    try {
      const save = await client.callTool({ name: "save_note", arguments: {} });
      expect(save.isError).toBeFalsy();
      for (const [name, args] of [
        ["get_current_time", {}],
        ["add_numbers", { a: 1, b: 1 }],
      ] as const) {
        const res = await client.callTool({ name, arguments: args });
        expect(res.isError).toBe(true);
        expect(JSON.stringify(res.content)).toContain("tools:read");
      }
    } finally {
      await client.close();
    }
  });

  it("rotates refresh tokens and revokes the family when a used one is replayed", async () => {
    const { verifier, challenge } = pkce();
    const code = await obtainCode("openid offline_access tools:read", challenge);
    const first = await exchange(code, verifier);
    expect(first.status).toBe(200);
    const t1 = (await first.json()) as { refresh_token?: string };
    expect(t1.refresh_token).toBeTruthy();

    const refresh = (token: string) =>
      fetch(`${origin}/api/auth/oauth2/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: CLIENT_ID,
          refresh_token: token,
          resource,
        }),
      });

    const second = await refresh(t1.refresh_token as string);
    expect(second.status).toBe(200);
    const t2 = (await second.json()) as { access_token: string; refresh_token?: string };
    expect(t2.refresh_token).toBeTruthy();
    expect(t2.refresh_token).not.toBe(t1.refresh_token);

    // Replaying the rotated token is rejected, and it takes the new token down with it.
    const replay = await refresh(t1.refresh_token as string);
    expect(replay.status).toBe(400);
    expect(((await replay.json()) as { error: string }).error).toBe("invalid_grant");
    const afterReplay = await refresh(t2.refresh_token as string);
    expect(afterReplay.status).toBe(400);
  });

  it("binds a DPoP token to its key and rejects it as a bearer token or without a proof", async () => {
    const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const tokenUrl = `${origin}/api/auth/oauth2/token`;
    const { verifier, challenge } = pkce();
    const code = await obtainCode("openid tools:read", challenge);
    const res = await fetch(tokenUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        dpop: dpopProof(keys, "POST", tokenUrl),
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: CLIENT_ID,
        code,
        code_verifier: verifier,
        redirect_uri: REDIRECT_URI,
        resource,
      }),
    });
    expect(res.status).toBe(200);
    const token = (await res.json()) as { access_token: string; token_type: string };
    expect(token.token_type.toLowerCase()).toBe("dpop");
    const claims = JSON.parse(
      Buffer.from(token.access_token.split(".")[1] as string, "base64url").toString("utf8"),
    ) as { cnf?: { jkt?: string } };
    expect(claims.cnf?.jkt).toBeTruthy();

    const call = (authorization: string, proof?: string) =>
      fetch(resource, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization,
          ...(proof ? { dpop: proof } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

    // Presented as a plain bearer token, or without a proof, or with a proof from another key.
    expect((await call(`Bearer ${token.access_token}`)).status).toBe(401);
    expect((await call(`DPoP ${token.access_token}`)).status).toBe(401);
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" });
    expect(
      (
        await call(
          `DPoP ${token.access_token}`,
          dpopProof(other, "POST", resource, token.access_token),
        )
      ).status,
    ).toBe(401);
    // The right key and proof gets past authentication.
    expect(
      (
        await call(
          `DPoP ${token.access_token}`,
          dpopProof(keys, "POST", resource, token.access_token),
        )
      ).status,
    ).not.toBe(401);
  });
});
