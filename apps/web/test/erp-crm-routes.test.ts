import { createTestDb } from "@agilesaas/db/testing";
import { member, user } from "@agilesaas/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let t: Awaited<ReturnType<typeof createTestDb>>;
let orgB: string;
// What getSession returns for the next request.
let current: { userId: string; activeOrganizationId?: string | null } | null = null;

vi.mock("@/lib/server", () => ({
  getDb: () => ({ db: t.db }),
  getAudit: () => ({ log: async () => {} }),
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
  const { organization } = await import("@agilesaas/db");
  await t.db.insert(organization).values({ id: orgB, name: "Org B", slug: orgB });
  await t.db.insert(user).values([
    { id: "ua", name: "A", email: "a@example.com" },
    { id: "ub", name: "B", email: "b@example.com" },
  ]);
  await t.db.insert(member).values([
    { id: "ma", organizationId: t.orgId, userId: "ua", role: "owner" },
    { id: "mb", organizationId: orgB, userId: "ub", role: "owner" },
    { id: "mv", organizationId: t.orgId, userId: "ub", role: "member" },
  ]);
}, 60_000);
afterAll(() => t.close());
beforeEach(() => {
  current = { userId: "ua", activeOrganizationId: t.orgId };
});

const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const invoiceBody = {
  lineItems: [{ description: "Work", quantity: 2, unitPrice: 50, taxRate: 10 }],
};

describe("CRM and ERP routes", () => {
  it("returns 401 without a session", async () => {
    current = null;
    const contacts = await import("../src/app/api/crm/contacts/route");
    const invoices = await import("../src/app/api/erp/invoices/route");
    expect((await contacts.GET(new Request("http://t/api/crm/contacts"))).status).toBe(401);
    expect((await invoices.GET(new Request("http://t/api/erp/invoices"))).status).toBe(401);
    expect(
      (await invoices.POST(new Request("http://t/api/erp/invoices", json(invoiceBody)))).status,
    ).toBe(401);
  });

  it("returns 403 when the active organization is not the user's", async () => {
    current = { userId: "ua", activeOrganizationId: orgB };
    const contacts = await import("../src/app/api/crm/contacts/route");
    const invoices = await import("../src/app/api/erp/invoices/route");
    const inventory = await import("../src/app/api/erp/inventory/route");
    expect((await contacts.GET(new Request("http://t/api/crm/contacts"))).status).toBe(403);
    expect(
      (await invoices.POST(new Request("http://t/api/erp/invoices", json(invoiceBody)))).status,
    ).toBe(403);
    expect((await inventory.GET(new Request("http://t/api/erp/inventory"))).status).toBe(403);
  });

  it("lets plain members read but not write", async () => {
    current = { userId: "ub", activeOrganizationId: t.orgId };
    const contacts = await import("../src/app/api/crm/contacts/route");
    const deals = await import("../src/app/api/crm/deals/route");
    const invoices = await import("../src/app/api/erp/invoices/route");
    expect((await contacts.GET(new Request("http://t/x"))).status).toBe(200);
    expect((await invoices.GET(new Request("http://t/x"))).status).toBe(200);
    const post = (body: unknown) => new Request("http://t/x", json(body));
    expect((await contacts.POST(post({ name: "Eve" }))).status).toBe(403);
    expect((await deals.POST(post({ title: "D" }))).status).toBe(403);
    expect((await invoices.POST(post(invoiceBody))).status).toBe(403);
  });

  it("creates and lists contacts, deals and invoices inside the org only", async () => {
    const contacts = await import("../src/app/api/crm/contacts/route");
    const deals = await import("../src/app/api/crm/deals/route");
    const invoices = await import("../src/app/api/erp/invoices/route");
    const one = await import("../src/app/api/erp/invoices/[id]/route");
    const pdf = await import("../src/app/api/erp/invoices/[id]/pdf/route");

    const c = await contacts.POST(
      new Request("http://t/api/crm/contacts", json({ name: "Alice", email: "al@example.com" })),
    );
    expect(c.status).toBe(201);
    const contact = (await c.json()).contact as { id: string };
    expect(
      (await deals.POST(new Request("http://t/api/crm/deals", json({ title: "Big", amount: 5 }))))
        .status,
    ).toBe(201);
    expect(
      (await contacts.POST(new Request("http://t/api/crm/contacts", json({ name: "" })))).status,
    ).toBe(400);

    const inv = await invoices.POST(
      new Request("http://t/api/erp/invoices", json({ ...invoiceBody, contactId: contact.id })),
    );
    expect(inv.status).toBe(201);
    const invoice = (await inv.json()).invoice as { id: string; total: string; taxTotal: string };
    expect([invoice.taxTotal, invoice.total]).toEqual(["10.00", "110.00"]);

    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    expect((await one.GET(new Request("http://t/x"), params(invoice.id))).status).toBe(200);
    const pdfRes = await pdf.GET(new Request("http://t/x"), params(invoice.id));
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    expect((await pdfRes.arrayBuffer()).byteLength).toBeGreaterThan(100);

    // The other org sees none of it and cannot fetch by id.
    current = { userId: "ub", activeOrganizationId: orgB };
    const listB = await (await invoices.GET(new Request("http://t/x"))).json();
    expect(listB.invoices).toEqual([]);
    expect((await (await contacts.GET(new Request("http://t/x"))).json()).contacts).toEqual([]);
    expect((await (await deals.GET(new Request("http://t/x"))).json()).deals).toEqual([]);
    expect((await one.GET(new Request("http://t/x"), params(invoice.id))).status).toBe(404);
    expect((await pdf.GET(new Request("http://t/x"), params(invoice.id))).status).toBe(404);

    // Linking to another org's contact is rejected.
    const cross = await invoices.POST(
      new Request("http://t/api/erp/invoices", json({ ...invoiceBody, contactId: contact.id })),
    );
    expect(cross.status).toBe(400);
    expect(
      (
        await deals.POST(
          new Request("http://t/api/crm/deals", json({ title: "X", contactId: contact.id })),
        )
      ).status,
    ).toBe(400);
  });
});
