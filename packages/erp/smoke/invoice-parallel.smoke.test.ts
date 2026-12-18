import { createDb, schema } from "@agilesaas/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InvoiceService } from "../src";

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
