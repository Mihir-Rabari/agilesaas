import { oauthClient } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveConsentRequest } from "../src/lib/consent";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
  const clients: (typeof oauthClient.$inferInsert)[] = [
    {
      id: "c1",
      clientId: "https://app.example.com/meta.json",
      name: "Real App",
      redirectUris: ["https://app.example.com/cb", "http://127.0.0.1:8976/callback"],
      scopes: ["openid", "tools:read"],
    },
    {
      id: "c2",
      clientId: "open-client",
      redirectUris: ["https://open.example.com/cb"],
      scopes: null,
    },
    {
      id: "c3",
      clientId: "off",
      name: "Off",
      redirectUris: ["https://off.example.com/cb"],
      disabled: true,
    },
  ];
  await t.db.insert(oauthClient).values(clients);
});
afterAll(async () => {
  await t?.close();
});

const query = {
  client_id: "https://app.example.com/meta.json",
  redirect_uri: "https://app.example.com/cb",
  scope: "openid tools:read",
};

describe("resolveConsentRequest", () => {
  it("returns the stored name and redirect URIs", async () => {
    expect(await resolveConsentRequest(t.db, query)).toEqual({
      ok: true,
      clientId: "https://app.example.com/meta.json",
      name: "Real App",
      redirectUris: ["https://app.example.com/cb", "http://127.0.0.1:8976/callback"],
      scopes: ["openid", "tools:read"],
    });
  });

  it("falls back to the client id when the client has no name", async () => {
    const r = await resolveConsentRequest(t.db, {
      client_id: "open-client",
      redirect_uri: "https://open.example.com/cb",
      scope: "anything",
    });
    expect(r).toMatchObject({ ok: true, name: "open-client", scopes: ["anything"] });
  });

  it("rejects a redirect URI the client did not register", async () => {
    const r = await resolveConsentRequest(t.db, { ...query, redirect_uri: "https://evil.test/cb" });
    expect(r.ok).toBe(false);
    expect(await resolveConsentRequest(t.db, { ...query, redirect_uri: undefined })).toMatchObject({
      ok: false,
    });
  });

  it("rejects scopes beyond the client's stored scopes", async () => {
    const r = await resolveConsentRequest(t.db, { ...query, scope: "openid tools:write" });
    expect(r.ok).toBe(false);
  });

  it("rejects unknown, missing and disabled clients", async () => {
    expect((await resolveConsentRequest(t.db, { ...query, client_id: "nope" })).ok).toBe(false);
    expect((await resolveConsentRequest(t.db, {})).ok).toBe(false);
    expect(
      (
        await resolveConsentRequest(t.db, {
          client_id: "off",
          redirect_uri: "https://off.example.com/cb",
        })
      ).ok,
    ).toBe(false);
  });
});
