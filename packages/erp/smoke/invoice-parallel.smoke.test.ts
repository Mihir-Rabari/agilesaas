import { createDb, schema } from "@agilesaas/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InvoiceService, LedgerService, OVERPAYMENT } from "../src";

// Skipped unless DATABASE_URL points at a migrated Postgres (see .github/workflows/smoke.yml).
// PGlite runs one connection, so only real Postgres can race two invoice creates.
const url = process.env.DATABASE_URL;

describe.skipIf(!url)("smoke: invoice numbering on real Postgres", () => {
  let handle: ReturnType<typeof createDb>;
  beforeAll(() => {
    handle = createDb(url!, { max: 10 });
  });
  afterAll(async () => {
    await handle?.close();
  });

  it("numbers parallel creates uniquely through the conflict retry", async () => {
    const org = crypto.randomUUID();
    await handle.db.insert(schema.organization).values({ id: org, name: "Race", slug: org });
    const svc = new InvoiceService(handle.db);
    const body = { lineItems: [{ description: "W", quantity: 1, unitPrice: 5 }] };
    // Five attempts per create is the service limit, so keep the burst within what it can absorb.
    const made = await Promise.all(Array.from({ length: 4 }, () => svc.create(org, body)));
    expect(made.map((i) => i.number).sort()).toEqual([
      "INV-00001",
      "INV-00002",
      "INV-00003",
      "INV-00004",
    ]);
    const rows = await handle.db
      .select()
      .from(schema.erpInvoices)
      .where(eq(schema.erpInvoices.organizationId, org));
    expect(rows).toHaveLength(4);
  });
});

describe.skipIf(!url)("smoke: partial payments on real Postgres", () => {
  let handle: ReturnType<typeof createDb>;
  beforeAll(() => {
    handle = createDb(url!, { max: 10 });
  });
  afterAll(async () => {
    await handle?.close();
  });

  it("lets only one of two payments racing past the outstanding amount succeed", async () => {
    const org = crypto.randomUUID();
    await handle.db.insert(schema.organization).values({ id: org, name: "Pay", slug: org });
    const svc = new InvoiceService(handle.db);
    const inv = await svc.create(org, {
      lineItems: [{ description: "W", quantity: 1, unitPrice: 100 }],
    });
    await svc.transition(org, inv.id, "issued");
    // Each payment alone fits in 100.00, both together do not.
    const results = await Promise.allSettled([
      svc.recordPayment(org, inv.id, { amount: 70 }),
      svc.recordPayment(org, inv.id, { amount: 70 }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((failed.reason as Error).message).toBe(OVERPAYMENT);
    const payments = await svc.listPayments(org, inv.id);
    expect(payments).toHaveLength(1);
    expect(await svc.get(org, inv.id)).toMatchObject({
      status: "partially_paid",
      paid: "70.00",
      outstanding: "30.00",
    });
    expect(await new LedgerService(handle.db).isBalanced(org)).toBe(true);
  });
});
