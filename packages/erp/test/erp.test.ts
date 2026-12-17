import { createTestDb } from "@agilesaas/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InventoryService, InvoiceService, computeTotal } from "../src";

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
