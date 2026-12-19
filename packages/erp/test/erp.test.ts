import { schema } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InventoryService,
  InvoiceService,
  LedgerService,
  OVERPAYMENT,
  computeTotal,
  isInvoiceNumberConflict,
} from "../src";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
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
    // Paid and void are final.
    await expect(svc.transition(t.orgId, a.id, "void")).rejects.toThrow(/Cannot move/);
    expect(await svc.transition(t.orgId, "missing", "issued")).toBeNull();
  });

  it("voiding reverses the ledger posting once and leaves the books balanced", async () => {
    const svc = new InvoiceService(t.db);
    const ledger = new LedgerService(t.db);
    const inv = await svc.create(t.orgId, {
      currency: "USD",
      lineItems: [{ description: "Work", quantity: 1, unitPrice: 100, taxRate: 10 }],
    });
    const before = await ledger.trialBalance(t.orgId, "USD");
    expect(before.find((r) => r.code === "1100")?.balance).toBe(11000);

    expect((await svc.transition(t.orgId, inv.id, "void"))?.status).toBe("void");
    const after = await ledger.trialBalance(t.orgId, "USD");
    for (const code of ["1100", "4000", "2100"]) {
      expect(after.find((r) => r.code === code)?.balance).toBe(0);
    }
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
    const reversals = await t.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.organizationId, t.orgId));
    expect(reversals.filter((e) => e.memo.startsWith("Reversal of: Invoice")).length).toBe(1);
    await expect(svc.transition(t.orgId, inv.id, "void")).rejects.toThrow(/Cannot move/);
  });

  it("paying clears the receivable into cash and keeps the books balanced", async () => {
    const svc = new InvoiceService(t.db);
    const ledger = new LedgerService(t.db);
    const inv = await svc.create(t.orgId, {
      currency: "USD",
      lineItems: [{ description: "Work", quantity: 1, unitPrice: 100, taxRate: 10 }],
    });
    await svc.transition(t.orgId, inv.id, "issued");
    expect((await svc.transition(t.orgId, inv.id, "paid"))?.status).toBe("paid");
    const rows = await ledger.trialBalance(t.orgId, "USD");
    expect(rows.find((r) => r.code === "1100")?.balance).toBe(0);
    expect(rows.find((r) => r.code === "1000")?.balance).toBe(11000);
    expect(rows.find((r) => r.code === "4000")?.balance).toBe(10000);
    // A second pay is refused and posts nothing more.
    await expect(svc.transition(t.orgId, inv.id, "paid")).rejects.toThrow(/Cannot move/);
    expect(
      (await ledger.trialBalance(t.orgId, "USD")).find((r) => r.code === "1000")?.balance,
    ).toBe(11000);
  });

  it("voids a draft with no total without a ledger entry", async () => {
    const svc = new InvoiceService(t.db);
    const free = await svc.create(t.orgId, {
      lineItems: [{ description: "Gift", quantity: 1, unitPrice: 0 }],
    });
    expect((await svc.transition(t.orgId, free.id, "void"))?.status).toBe("void");
  });
});

describe("partial invoice payments", () => {
  async function issued(svc: InvoiceService, unitPrice = 100) {
    const inv = await svc.create(t.orgId, {
      currency: "EUR",
      lineItems: [{ description: "Work", quantity: 1, unitPrice, taxRate: 10 }],
    });
    await svc.transition(t.orgId, inv.id, "issued");
    return inv;
  }

  it("moves to partially_paid, then paid when settled, with balanced postings", async () => {
    const svc = new InvoiceService(t.db);
    const ledger = new LedgerService(t.db);
    const inv = await issued(svc); // total 110.00
    const first = await svc.recordPayment(t.orgId, inv.id, { amount: 40, method: "upi" });
    expect(first?.invoice.status).toBe("partially_paid");
    expect(first?.invoice).toMatchObject({ paid: "40.00", outstanding: "70.00" });
    expect(first?.payment.ledgerEntryId).toBeTruthy();
    const second = await svc.recordPayment(t.orgId, inv.id, { amount: 70, reference: "ch-1" });
    expect(second?.invoice.status).toBe("paid");
    expect(second?.invoice).toMatchObject({ paid: "110.00", outstanding: "0.00" });
    const rows = await ledger.trialBalance(t.orgId, "EUR");
    expect(rows.find((r) => r.code === "1100")?.balance).toBe(0);
    expect(rows.find((r) => r.code === "1000")?.balance).toBe(11000);
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
    expect(await svc.listPayments(t.orgId, inv.id)).toHaveLength(2);
    expect(await svc.get(t.orgId, inv.id)).toMatchObject({ status: "paid", outstanding: "0.00" });
    await expect(svc.recordPayment(t.orgId, inv.id, { amount: 1 })).rejects.toThrow(
      /Cannot record a payment/,
    );
  });

  it("rejects overpayment and bad amounts and posts nothing", async () => {
    const svc = new InvoiceService(t.db);
    const inv = await issued(svc, 10); // total 11.00
    await svc.recordPayment(t.orgId, inv.id, { amount: 5 });
    await expect(svc.recordPayment(t.orgId, inv.id, { amount: 6.01 })).rejects.toThrow(OVERPAYMENT);
    await expect(svc.recordPayment(t.orgId, inv.id, { amount: 0 })).rejects.toThrow();
    await expect(svc.recordPayment(t.orgId, inv.id, { amount: 1.005 })).rejects.toThrow();
    expect(await svc.listPayments(t.orgId, inv.id)).toHaveLength(1);
    expect((await svc.get(t.orgId, inv.id))?.status).toBe("partially_paid");
  });

  it("refuses payment on a draft or void invoice and across organizations", async () => {
    const svc = new InvoiceService(t.db);
    const draft = await svc.create(t.orgId, {
      lineItems: [{ description: "W", quantity: 1, unitPrice: 5 }],
    });
    await expect(svc.recordPayment(t.orgId, draft.id, { amount: 1 })).rejects.toThrow(/draft/);
    await svc.transition(t.orgId, draft.id, "void");
    await expect(svc.recordPayment(t.orgId, draft.id, { amount: 1 })).rejects.toThrow(/void/);
    const inv = await issued(svc);
    expect(await svc.recordPayment(crypto.randomUUID(), inv.id, { amount: 1 })).toBeNull();
  });

  it("blocks voiding once a payment exists", async () => {
    const svc = new InvoiceService(t.db);
    const inv = await issued(svc);
    await svc.recordPayment(t.orgId, inv.id, { amount: 10 });
    await expect(svc.transition(t.orgId, inv.id, "void")).rejects.toThrow(/Cannot move/);
    await expect(svc.transition(t.orgId, inv.id, "partially_paid")).rejects.toThrow(/Cannot move/);
    expect((await svc.get(t.orgId, inv.id))?.status).toBe("partially_paid");
  });

  it("marking a partly paid invoice paid pays the remaining balance", async () => {
    const svc = new InvoiceService(t.db);
    const ledger = new LedgerService(t.db);
    const inv = await issued(svc);
    await svc.recordPayment(t.orgId, inv.id, { amount: 10 });
    expect((await svc.transition(t.orgId, inv.id, "paid"))?.status).toBe("paid");
    expect(await svc.listPayments(t.orgId, inv.id)).toHaveLength(2);
    expect((await svc.get(t.orgId, inv.id))?.outstanding).toBe("0.00");
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
  });

  it("rolls back the payment row and status when the ledger post fails", async () => {
    class Failing extends LedgerService {
      override postWithin(): never {
        throw new Error("ledger down");
      }
    }
    const good = new InvoiceService(t.db);
    const inv = await issued(good);
    const bad = new InvoiceService(t.db, new Failing(t.db));
    await expect(bad.recordPayment(t.orgId, inv.id, { amount: 10 })).rejects.toThrow("ledger down");
    expect(await good.listPayments(t.orgId, inv.id)).toHaveLength(0);
    expect((await good.get(t.orgId, inv.id))?.status).toBe("issued");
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

  describe("retry on a number conflict", () => {
    // A trigger raises the same error Postgres raises for a lost numbering race (SQLSTATE 23505 on
    // the number index), a set number of times. The failed attempt's transaction rolls back, so
    // the retry runs the whole create again.
    // A sequence counts the attempts because its increments survive the rollback, unlike a table.
    const setConflicts = async (n: number) => {
      await t.client.exec(`
        drop sequence if exists conflict_attempts;
        create sequence conflict_attempts;
        create or replace function raise_number_conflict() returns trigger as $$
        begin
          if nextval('conflict_attempts') <= ${n} then
            raise exception 'duplicate invoice number' using errcode = '23505',
              constraint = 'erp_invoices_org_number_idx';
          end if;
          return new;
        end $$ language plpgsql;
        drop trigger if exists force_conflict on erp_invoices;
        create trigger force_conflict before insert on erp_invoices
          for each row execute function raise_number_conflict();
      `);
    };
    const attempts = async () =>
      (await t.client.query<{ n: number }>(`select last_value as n from conflict_attempts`)).rows[0]
        ?.n;
    const clear = () => t.client.exec(`drop trigger if exists force_conflict on erp_invoices`);

    it("retries after a conflict and ends with one invoice and one ledger entry", async () => {
      const org = crypto.randomUUID();
      await t.db.insert(schema.organization).values({ id: org, name: "Retry", slug: org });
      await setConflicts(2);
      try {
        const inv = await new InvoiceService(t.db).create(org, body);
        expect(inv.number).toBe("INV-00001");
        expect(await attempts()).toBe(3);
        const rows = await t.db
          .select()
          .from(schema.erpInvoices)
          .where(eq(schema.erpInvoices.organizationId, org));
        expect(rows).toHaveLength(1);
        const entries = await t.db
          .select()
          .from(schema.ledgerEntries)
          .where(eq(schema.ledgerEntries.organizationId, org));
        expect(entries).toHaveLength(1);
      } finally {
        await clear();
      }
    });

    it("gives up after five attempts and surfaces the conflict", async () => {
      const org = crypto.randomUUID();
      await t.db.insert(schema.organization).values({ id: org, name: "Giveup", slug: org });
      await setConflicts(99);
      try {
        const err = await new InvoiceService(t.db).create(org, body).catch((e: unknown) => e);
        expect(isInvoiceNumberConflict(err)).toBe(true);
        expect(await attempts()).toBe(5);
        expect(
          await t.db
            .select()
            .from(schema.erpInvoices)
            .where(eq(schema.erpInvoices.organizationId, org)),
        ).toHaveLength(0);
      } finally {
        await clear();
      }
    });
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
