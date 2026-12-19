import { createTestDb } from "@agilesaas/db/testing";
import { member, organization, schema, user } from "@agilesaas/db";
import { LedgerService } from "@agilesaas/erp";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let t: Awaited<ReturnType<typeof createTestDb>>;
let orgB: string;
let current: { userId: string; activeOrganizationId?: string | null } | null = null;
const audit: { action: string }[] = [];

vi.mock("@/lib/server", () => ({
  getDb: () => ({ db: t.db }),
  getAudit: () => ({ log: async (e: { action: string }) => void audit.push(e) }),
  clientIp: () => undefined,
  rateLimit: async () => null,
  getSession: async () =>
    current && {
      user: { id: current.userId, name: current.userId },
      session: { activeOrganizationId: current.activeOrganizationId },
    },
}));

beforeAll(async () => {
  t = await createTestDb();
  orgB = crypto.randomUUID();
  await t.db.insert(organization).values({ id: orgB, name: "Org B", slug: orgB });
  await t.db.insert(user).values([
    { id: "ua", name: "A", email: "a@example.com" },
    { id: "ub", name: "B", email: "b@example.com" },
    { id: "uc", name: "C", email: "c@example.com" },
  ]);
  await t.db.insert(member).values([
    { id: "ma", organizationId: t.orgId, userId: "ua", role: "owner" },
    { id: "mb", organizationId: orgB, userId: "ub", role: "owner" },
    { id: "mv", organizationId: t.orgId, userId: "uc", role: "member" },
  ]);
}, 60_000);
afterAll(() => t.close());
beforeEach(() => {
  current = { userId: "ua", activeOrganizationId: t.orgId };
});

const post = (body: unknown) =>
  new Request("http://t/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function seedInvoice(): Promise<string> {
  const invoices = await import("../src/app/api/erp/invoices/route");
  const res = await invoices.POST(
    post({ lineItems: [{ description: "Work", quantity: 1, unitPrice: 100, taxRate: 10 }] }),
  );
  return ((await res.json()).invoice as { id: string }).id;
}

describe("invoice payments route", () => {
  it("records partial then final payments, rejects overpayment, audits", async () => {
    const status = await import("../src/app/api/erp/invoices/[id]/status/route");
    const pay = await import("../src/app/api/erp/invoices/[id]/payments/route");
    const id = await seedInvoice(); // total 110.00
    expect((await pay.POST(post({ amount: 10 }), params(id))).status).toBe(409);
    await status.POST(post({ status: "issued" }), params(id));
    audit.length = 0;
    const part = await pay.POST(post({ amount: 40, method: "cash" }), params(id));
    expect(part.status).toBe(201);
    expect((await part.json()).invoice).toMatchObject({
      status: "partially_paid",
      outstanding: "70.00",
    });
    expect((await pay.POST(post({ amount: 70.01 }), params(id))).status).toBe(422);
    expect((await pay.POST(post({ amount: -1 }), params(id))).status).toBe(400);
    expect((await status.POST(post({ status: "void" }), params(id))).status).toBe(409);
    const last = await pay.POST(post({ amount: 70 }), params(id));
    expect((await last.json()).invoice.status).toBe("paid");
    expect(audit.map((a) => a.action)).toEqual(["erp.invoice_payment", "erp.invoice_payment"]);
    const list = await pay.GET(new Request("http://t/x"), params(id));
    expect((await list.json()).payments).toHaveLength(2);
  });

  it("rejects plain members and other organizations", async () => {
    const pay = await import("../src/app/api/erp/invoices/[id]/payments/route");
    const id = await seedInvoice();
    current = { userId: "uc", activeOrganizationId: t.orgId };
    expect((await pay.POST(post({ amount: 1 }), params(id))).status).toBe(403);
    expect((await pay.GET(new Request("http://t/x"), params(id))).status).toBe(200);
    current = { userId: "ub", activeOrganizationId: orgB };
    expect((await pay.POST(post({ amount: 1 }), params(id))).status).toBe(404);
    expect((await pay.GET(new Request("http://t/x"), params(id))).status).toBe(404);
    current = null;
    expect((await pay.POST(post({ amount: 1 }), params(id))).status).toBe(401);
  });
});

describe("invoice status route", () => {
  it("rejects anonymous, non-member and plain-member callers", async () => {
    const status = await import("../src/app/api/erp/invoices/[id]/status/route");
    const id = await seedInvoice();
    current = null;
    expect((await status.POST(post({ status: "issued" }), params(id))).status).toBe(401);
    current = { userId: "ua", activeOrganizationId: orgB };
    expect((await status.POST(post({ status: "issued" }), params(id))).status).toBe(403);
    current = { userId: "uc", activeOrganizationId: t.orgId };
    expect((await status.POST(post({ status: "issued" }), params(id))).status).toBe(403);
  });

  it("does not touch another organization's invoice", async () => {
    const status = await import("../src/app/api/erp/invoices/[id]/status/route");
    const id = await seedInvoice();
    current = { userId: "ub", activeOrganizationId: orgB };
    expect((await status.POST(post({ status: "void" }), params(id))).status).toBe(404);
    const [row] = await t.db.select().from(schema.erpInvoices).where(eq(schema.erpInvoices.id, id));
    expect(row?.status).toBe("draft");
  });

  it("validates the body and the transition", async () => {
    const status = await import("../src/app/api/erp/invoices/[id]/status/route");
    const id = await seedInvoice();
    expect((await status.POST(post({ status: "bogus" }), params(id))).status).toBe(400);
    expect((await status.POST(post({ status: "paid" }), params(id))).status).toBe(409);
    expect((await status.POST(post({ status: "issued" }), params(id))).status).toBe(200);
    expect((await status.POST(post({ status: "paid" }), params(id))).status).toBe(200);
    expect((await status.POST(post({ status: "void" }), params(id))).status).toBe(409);
  });

  it("voids with a reversing ledger entry and writes an audit record", async () => {
    const status = await import("../src/app/api/erp/invoices/[id]/status/route");
    const id = await seedInvoice();
    audit.length = 0;
    const res = await status.POST(post({ status: "void" }), params(id));
    expect(res.status).toBe(200);
    expect(audit.map((a) => a.action)).toEqual(["erp.invoice_void"]);
    const [entry] = await t.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.reference, id));
    const reversal = await t.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.reversalOf, entry!.id));
    expect(reversal).toHaveLength(1);
    expect(await new LedgerService(t.db).isBalanced(t.orgId)).toBe(true);
  });
});

describe("inventory routes", () => {
  it("rejects anonymous, non-member and plain-member callers", async () => {
    const inventory = await import("../src/app/api/erp/inventory/route");
    const adjust = await import("../src/app/api/erp/inventory/adjust/route");
    const item = { sku: "S-1", name: "Widget" };
    current = null;
    expect((await inventory.POST(post(item))).status).toBe(401);
    expect((await adjust.POST(post({ sku: "S-1", delta: 1 }))).status).toBe(401);
    current = { userId: "ua", activeOrganizationId: orgB };
    expect((await inventory.POST(post(item))).status).toBe(403);
    expect((await adjust.POST(post({ sku: "S-1", delta: 1 }))).status).toBe(403);
    current = { userId: "uc", activeOrganizationId: t.orgId };
    expect((await inventory.POST(post(item))).status).toBe(403);
    expect((await adjust.POST(post({ sku: "S-1", delta: 1 }))).status).toBe(403);
  });

  it("creates, renames and adjusts stock inside the organization", async () => {
    const inventory = await import("../src/app/api/erp/inventory/route");
    const adjust = await import("../src/app/api/erp/inventory/adjust/route");
    audit.length = 0;
    expect((await inventory.POST(post({ sku: "S-2", name: "Gadget" }))).status).toBe(201);
    expect((await inventory.POST(post({ sku: "S-2", name: "Gadget v2" }))).status).toBe(201);
    expect((await inventory.POST(post({ sku: "" }))).status).toBe(400);
    const up = await adjust.POST(post({ sku: "S-2", delta: 5 }));
    expect((await up.json()).item.quantity).toBe(5);
    expect((await adjust.POST(post({ sku: "S-2", delta: -6 }))).status).toBe(409);
    expect((await adjust.POST(post({ sku: "S-2", delta: 1.5 }))).status).toBe(400);
    expect(audit.map((a) => a.action)).toEqual([
      "erp.inventory_saved",
      "erp.inventory_saved",
      "erp.inventory_adjusted",
    ]);

    // Organization B has its own SKU namespace and cannot adjust this one.
    current = { userId: "ub", activeOrganizationId: orgB };
    expect((await adjust.POST(post({ sku: "S-2", delta: 1 }))).status).toBe(409);
    const list = await (await inventory.GET(new Request("http://t/x"))).json();
    expect(list.items).toEqual([]);
  });
});

describe("deal stage route", () => {
  async function seedDeal(): Promise<string> {
    const deals = await import("../src/app/api/crm/deals/route");
    const res = await deals.POST(post({ title: "Big" }));
    return ((await res.json()).deal as { id: string }).id;
  }

  it("rejects anonymous, non-member and plain-member callers", async () => {
    const stage = await import("../src/app/api/crm/deals/[id]/stage/route");
    const id = await seedDeal();
    current = null;
    expect((await stage.POST(post({ stage: "won" }), params(id))).status).toBe(401);
    current = { userId: "ua", activeOrganizationId: orgB };
    expect((await stage.POST(post({ stage: "won" }), params(id))).status).toBe(403);
    current = { userId: "uc", activeOrganizationId: t.orgId };
    expect((await stage.POST(post({ stage: "won" }), params(id))).status).toBe(403);
  });

  it("moves a deal, validates the stage and hides other organizations' deals", async () => {
    const stage = await import("../src/app/api/crm/deals/[id]/stage/route");
    const id = await seedDeal();
    audit.length = 0;
    const res = await stage.POST(post({ stage: "qualified" }), params(id));
    expect((await res.json()).deal.stage).toBe("qualified");
    expect(audit.map((a) => a.action)).toEqual(["crm.deal_stage_changed"]);
    expect((await stage.POST(post({ stage: "nope" }), params(id))).status).toBe(400);
    expect((await stage.POST(post({ stage: "won" }), params("missing"))).status).toBe(404);

    current = { userId: "ub", activeOrganizationId: orgB };
    expect((await stage.POST(post({ stage: "won" }), params(id))).status).toBe(404);
    const [row] = await t.db.select().from(schema.crmDeals).where(eq(schema.crmDeals.id, id));
    expect(row?.stage).toBe("qualified");
  });
});
