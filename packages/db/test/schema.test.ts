import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../src/schema";
import { createTestDb } from "../src/testing";

describe("schema", () => {
  it("defines the required tables", () => {
    const names = Object.values(schema)
      .filter((v) => is(v, PgTable))
      .map((t) => getTableConfig(t as PgTable).name);
    for (const n of [
      "user",
      "session",
      "account",
      "organization",
      "member",
      "subscriptions",
      "crm_contacts",
      "crm_deals",
      "audit_log",
      "payments",
      "webhook_events",
    ]) {
      expect(names).toContain(n);
    }
  });

  it("scopes product tables by organization", () => {
    for (const t of [
      schema.crmContacts,
      schema.crmDeals,
      schema.subscriptions,
      schema.erpInvoices,
    ]) {
      expect(getTableConfig(t).columns.map((c) => c.name)).toContain("organization_id");
    }
  });
});

describe("DrizzleAuditSink", () => {
  it("writes audit rows", async () => {
    const { createTestDb } = await import("../src/testing");
    const { DrizzleAuditSink } = await import("../src");
    const t = await createTestDb();
    await new DrizzleAuditSink(t.db).write({
      action: "x.y",
      orgId: t.orgId,
      metadata: { a: 1 },
      at: new Date(),
    });
    const rows = await t.db.select().from(schema.auditLog);
    expect(rows[0]?.action).toBe("x.y");
    await t.close();
  }, 30_000);
});

describe("oauth tables", () => {
  it("deleting a user removes their tokens and consents", async () => {
    const t = await createTestDb();
    try {
      await t.client.exec(`
        insert into "user" (id, name, email) values ('u1', 'U', 'u@example.com');
        insert into oauth_client (id, client_id, redirect_uris) values ('c1', 'client-1', '{http://localhost/cb}');
        insert into oauth_consent (id, client_id, user_id, scopes) values ('co1', 'client-1', 'u1', '{a}');
        insert into oauth_refresh_token (id, token, client_id, user_id, scopes) values ('r1', 't1', 'client-1', 'u1', '{a}');
        insert into oauth_access_token (id, token, client_id, user_id, refresh_id, scopes) values ('a1', 't2', 'client-1', 'u1', 'r1', '{a}');
      `);
      await t.client.exec(`delete from "user" where id = 'u1'`);
      for (const table of ["oauth_consent", "oauth_refresh_token", "oauth_access_token"]) {
        const r = await t.client.query<{ n: number }>(`select count(*)::int as n from ${table}`);
        expect(r.rows[0]?.n).toBe(0);
      }
    } finally {
      await t.close();
    }
  }, 30_000);
});
