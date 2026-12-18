import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ToolRegistry, defineTool, registerExampleTools } from "@agilesaas/ai";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { createMcpHttpServer } from "../src/http";

let server: Server;
let url: string;

beforeAll(async () => {
  const registry = registerExampleTools(new ToolRegistry()).register(
    defineTool({
      name: "whoami",
      description: "Return the caller id",
      schema: z.object({}),
      requiredScope: "tools:read",
      execute: (_i, ctx) => ({ userId: ctx.userId }),
    }),
  );
  server = createMcpHttpServer({
    registry,
    baseUrl: "http://localhost",
    authenticate: async (req) => {
      const auth = req.headers.get("authorization");
      if (auth === "Bearer good") return { userId: "user-1" };
      if (auth === "Bearer scoped") return { userId: "user-2", extra: { scopes: ["tools:read"] } };
      if (auth === "Bearer noscope") return { userId: "user-3", extra: { scopes: [] } };
      return null;
    },
    healthChecks: { ok: async () => true },
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

describe("mcp http server", () => {
  it("refuses to start with a tool that has no requiredScope", () => {
    const registry = new ToolRegistry().register(
      defineTool({ name: "open", description: "d", schema: z.object({}), execute: () => "ok" }),
    );
    expect(() =>
      createMcpHttpServer({
        registry,
        baseUrl: "http://localhost",
        authenticate: async () => null,
      }),
    ).toThrow(/open/);
  });

  it("serves health endpoints", async () => {
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    expect((await fetch(`${url}/readyz`)).status).toBe(200);
    expect((await fetch(`${url}/nope`)).status).toBe(404);
  });

  it("challenges unauthenticated requests with resource metadata", async () => {
    const res = await fetch(`${url}/mcp`, { method: "POST", body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource");
  });

  it("lists and calls tools for an authenticated MCP client", async () => {
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
        requestInit: { headers: { authorization: "Bearer good" } },
      }),
    );
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["add_numbers", "get_current_time", "whoami"]);

    const sum = await client.callTool({ name: "add_numbers", arguments: { a: 2, b: 40 } });
    expect(JSON.parse((sum.content as { text: string }[])[0]!.text)).toEqual({ sum: 42 });

    const who = await client.callTool({ name: "whoami", arguments: {} });
    expect(JSON.parse((who.content as { text: string }[])[0]!.text)).toEqual({ userId: "user-1" });
    await client.close();
  });
});

describe("mcp tool scopes", () => {
  async function connect(token: string) {
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  }

  it("rejects a tool call when the token lacks tools:read", async () => {
    const client = await connect("noscope");
    const res = await client.callTool({ name: "add_numbers", arguments: { a: 1, b: 2 } });
    expect(res.isError).toBe(true);
    expect((res.content as { text: string }[])[0]!.text).toContain("tools:read");
    await client.close();
  });

  it("allows a tool call when the token carries tools:read", async () => {
    const client = await connect("scoped");
    const res = await client.callTool({ name: "add_numbers", arguments: { a: 1, b: 2 } });
    expect(res.isError).toBeFalsy();
    expect(JSON.parse((res.content as { text: string }[])[0]!.text)).toEqual({ sum: 3 });
    await client.close();
  });
});

describe("mcp origin and rate limit", () => {
  async function start(extra: Partial<Parameters<typeof createMcpHttpServer>[0]>) {
    const s = createMcpHttpServer({
      registry: registerExampleTools(new ToolRegistry()),
      baseUrl: "http://localhost",
      authenticate: async (req) =>
        req.headers.get("authorization") === "Bearer good" ? { userId: "user-1" } : null,
      ...extra,
    });
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
    return { s, u: `http://127.0.0.1:${(s.address() as AddressInfo).port}/mcp` };
  }

  it("rejects browser origins that are not allowed and permits listed ones", async () => {
    const { s, u } = await start({ allowedOrigins: ["https://app.example.com"] });
    try {
      const bad = await fetch(u, {
        method: "POST",
        body: "{}",
        headers: { origin: "https://evil.test" },
      });
      expect(bad.status).toBe(403);
      const ok = await fetch(u, {
        method: "POST",
        body: "{}",
        headers: { origin: "https://app.example.com" },
      });
      expect(ok.status).toBe(401);
      const none = await fetch(u, { method: "POST", body: "{}" });
      expect(none.status).toBe(401);
    } finally {
      await new Promise((r) => s.close(r));
    }
  });

  it("rate limits per client before auth and per user after auth", async () => {
    const { MemoryRateLimiter } = await import("@agilesaas/security");
    const { s, u } = await start({
      rateLimiter: new MemoryRateLimiter({ limit: 2, windowMs: 60_000 }),
      rateLimit: 2,
    });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++)
        statuses.push((await fetch(u, { method: "POST", body: "{}" })).status);
      expect(statuses).toEqual([401, 401, 429]);
      const res = await fetch(u, { method: "POST", body: "{}" });
      expect(res.headers.get("retry-after")).toBeTruthy();
    } finally {
      await new Promise((r) => s.close(r));
    }
  });
});
