import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../src/schema";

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
