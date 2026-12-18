import { schema } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InventoryService,
  InvoiceService,
  LedgerService,
  computeTotal,
  isInvoiceNumberConflict,
} from "../src";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
}, 30_000);
afterAll(() => t.close());

describe("invoices", () => {
  it("computes totals without float drift", () => {
    expect(computeTotal([{ description: "a", quantity: 3, unitPrice: 0.1 }])).toBe("0.30");
  });

  it("numbers sequentially and enforces transitions", async () => {
    const svc = new InvoiceService(t.db);
    const a = await svc.create(t.orgId, {
      lineItems: [{ description: "Work", quantity: 2, unitPrice: 50 }],
    });
    const b = await svc.create(t.orgId, {
      lineItems: [{ description: "More", quantity: 1, unitPrice: 10 }],
    });
    expect([a.number, b.number]).toEqual(["INV-00001", "INV-00002"]);
    expect(a.total).toBe("100.00");
    await expect(svc.transition(t.orgId, a.id, "paid")).rejects.toThrow(/Cannot move/);
    expect((await svc.transition(t.orgId, a.id, "issued"))?.issuedAt).toBeInstanceOf(Date);
    expect((await svc.transition(t.orgId, a.id, "paid"))?.status).toBe("paid");
  });
});

describe("inventory", () => {
  it("adjusts stock and blocks negatives", async () => {
    const inv = new InventoryService(t.db);
    await inv.upsertItem(t.orgId, "SKU-1", "Widget");
    expect((await inv.adjust(t.orgId, "SKU-1", 10)).quantity).toBe(10);
    expect((await inv.adjust(t.orgId, "SKU-1", -4)).quantity).toBe(6);
    await expect(inv.adjust(t.orgId, "SKU-1", -7)).rejects.toThrow(/insufficient/);
    await expect(inv.adjust(t.orgId, "NOPE", 1)).rejects.toThrow();
  });
});

describe("invoice numbering", () => {
  const body = { lineItems: [{ description: "W", quantity: 1, unitPrice: 5 }] };

  it("numbers concurrent creates without surfacing a conflict", async () => {
    const org = crypto.randomUUID();
    await t.db.insert(schema.organization).values({ id: org, name: "Num", slug: org });
    const svc = new InvoiceService(t.db);
    const made = await Promise.all([
      svc.create(org, body),
      svc.create(org, body),
      svc.create(org, body),
    ]);
    expect(new Set(made.map((i) => i.number)).size).toBe(3);
  });

  it("keeps numbering past a deleted invoice instead of colliding", async () => {
    const org = crypto.randomUUID();
    await t.db.insert(schema.organization).values({ id: org, name: "Del", slug: org });
    const svc = new InvoiceService(t.db);
    const first = await svc.create(org, body);
    await svc.create(org, body);
    await t.db.delete(schema.erpInvoices).where(eq(schema.erpInvoices.id, first.id));
    expect((await svc.create(org, body)).number).toBe("INV-00003");
  });

  it("recognizes a unique violation on the number index, also when wrapped", () => {
    const pg = { code: "23505", constraint: "erp_invoices_org_number_idx" };
    expect(isInvoiceNumberConflict(pg)).toBe(true);
    expect(isInvoiceNumberConflict({ cause: pg })).toBe(true);
    expect(isInvoiceNumberConflict({ code: "23505", constraint: "other_idx" })).toBe(false);
  });
});

describe("invoice tax and ledger posting", () => {
  it("stores tax totals and posts a balanced entry", async () => {
    const org = crypto.randomUUID();
    await t.db.insert(schema.organization).values({ id: org, name: "Tax", slug: org });
    const svc = new InvoiceService(t.db);
    const inv = await svc.create(org, {
      lineItems: [
        { description: "Service", quantity: 1, unitPrice: 100, taxRate: 18 },
        { description: "Exempt", quantity: 2, unitPrice: 10 },
      ],
    });
    expect([inv.subtotal, inv.taxTotal, inv.total]).toEqual(["120.00", "18.00", "138.00"]);
    const ledger = new LedgerService(t.db);
    const tb = Object.fromEntries((await ledger.trialBalance(org)).map((r) => [r.code, r]));
    expect(tb["1100"]!.debit).toBe(13800);
    expect(tb["4000"]!.credit).toBe(12000);
    expect(tb["2100"]!.credit).toBe(1800);
    expect(await ledger.isBalanced(org)).toBe(true);
    const [entry] = await t.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.reference, inv.id));
    expect(entry?.memo).toBe(`Invoice ${inv.number}`);
  });

  it("leaves no invoice when ledger posting fails", async () => {
    class FailingLedger extends LedgerService {
      override postWithin(): never {
        throw new Error("ledger down");
      }
    }
    const org = crypto.randomUUID();
    await t.db.insert(schema.organization).values({ id: org, name: "Rollback", slug: org });
    const svc = new InvoiceService(t.db, new FailingLedger(t.db));
    await expect(
      svc.create(org, { lineItems: [{ description: "x", quantity: 1, unitPrice: 5 }] }),
    ).rejects.toThrow("ledger down");
    expect(await svc.list(org)).toHaveLength(0);
    expect(
      await t.db
        .select()
        .from(schema.ledgerAccounts)
        .where(eq(schema.ledgerAccounts.organizationId, org)),
    ).toHaveLength(0);
  });
});
