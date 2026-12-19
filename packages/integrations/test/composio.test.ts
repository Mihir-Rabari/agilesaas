import { describe, expect, it, vi } from "vitest";
import { ComposioProvider, IntegrationError, createIntegrationProvider } from "../src";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("ComposioProvider", () => {
  it("connects an app and returns the redirect url", async () => {
    const f = vi.fn(async () =>
      json({ connected_account_id: "ca_1", redirect_url: "https://auth.example/x" }),
    );
    const p = new ComposioProvider({ apiKey: "k", fetch: f as never });
    const r = await p.connect("u1", "ac_gmail", "https://app/cb");
    expect(r).toEqual({ redirectUrl: "https://auth.example/x", connectionId: "ca_1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://backend.composio.dev/api/v3.1/connected_accounts/link");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("k");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      auth_config_id: "ac_gmail",
      user_id: "u1",
      callback_url: "https://app/cb",
    });
  });

  it("lists connections", async () => {
    const f = vi.fn(async () =>
      json({ items: [{ id: "c1", status: "ACTIVE", toolkit: { slug: "gmail" } }] }),
    );
    const p = new ComposioProvider({ apiKey: "k", fetch: f as never });
    expect(await p.listConnections("a b")).toEqual([{ id: "c1", app: "gmail", status: "ACTIVE" }]);
    expect((f.mock.calls[0] as unknown as [string])[0]).toContain("user_ids=a%20b");
  });

  it("executes tools and surfaces errors", async () => {
    const ok = new ComposioProvider({
      apiKey: "k",
      fetch: (async () => json({ successful: true, data: { id: 1 } })) as never,
    });
    expect(await ok.executeTool("u", "GMAIL_SEND_EMAIL", { to: "a" }, "ca_1")).toEqual({
      successful: true,
      data: { id: 1 },
      error: undefined,
    });
    const bad = new ComposioProvider({ apiKey: "k", fetch: (async () => json({}, 500)) as never });
    await expect(bad.executeTool("u", "X", {})).rejects.toThrow(IntegrationError);
  });

  it("factory is env driven", () => {
    expect(createIntegrationProvider({})).toBeUndefined();
    expect(createIntegrationProvider({ COMPOSIO_API_KEY: "k" })).toBeInstanceOf(ComposioProvider);
  });
});
