import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../src/testing";

type T = Awaited<ReturnType<typeof createTestDb>>;

const sql = readFileSync(
  fileURLToPath(new URL("../drizzle/0013_backfill_paid_invoice_payments.sql", import.meta.url)),
  "utf8",
);

describe("0013 backfill of paid invoices", () => {
  let t: T;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(() => t.close());

  it("adds one payment per legacy paid invoice, links the ledger entry, and is idempotent", async () => {
    const o = t.orgId;
    await t.client.exec(`
      INSERT INTO erp_invoices (id, organization_id, number, status, total) VALUES
        ('inv-paid', '${o}', 'A-1', 'paid', '118.00'),
        ('inv-paid-noledger', '${o}', 'A-2', 'paid', '50.00'),
        ('inv-zero', '${o}', 'A-3', 'paid', '0'),
        ('inv-issued', '${o}', 'A-4', 'issued', '10.00'),
        ('inv-has-row', '${o}', 'A-5', 'paid', '20.00');
      INSERT INTO ledger_entries (id, organization_id, memo, reference, posted_at)
        VALUES ('le-1', '${o}', 'Payment', 'inv-paid:payment', '2024-05-01 10:00:00');
      INSERT INTO erp_invoice_payments (id, organization_id, invoice_id, amount)
        VALUES ('existing', '${o}', 'inv-has-row', '20.00');
    `);

    await t.client.exec(sql);
    await t.client.exec(sql);

    const { rows } = await t.client.query<{
      invoice_id: string;
      amount: string;
      method: string;
      ledger_entry_id: string | null;
      paid_at: Date;
    }>(
      `SELECT invoice_id, amount, method, ledger_entry_id, paid_at FROM erp_invoice_payments ORDER BY invoice_id`,
    );
    expect(rows.map((r) => r.invoice_id)).toEqual(["inv-has-row", "inv-paid", "inv-paid-noledger"]);
    const paid = rows.find((r) => r.invoice_id === "inv-paid")!;
    expect(paid).toMatchObject({ amount: "118.00", method: "other", ledger_entry_id: "le-1" });
    expect(new Date(paid.paid_at).toISOString()).toBe("2024-05-01T10:00:00.000Z");
    expect(rows.find((r) => r.invoice_id === "inv-paid-noledger")).toMatchObject({
      amount: "50.00",
      ledger_entry_id: null,
    });
  });
});
