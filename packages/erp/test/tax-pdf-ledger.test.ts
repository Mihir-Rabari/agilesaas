import { createTestDb } from "@agilesaas/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LedgerService,
  assertBalanced,
  isReversalConflict,
  calculateTax,
  renderInvoicePdf,
} from "../src";

describe("tax", () => {
  it("adds exclusive tax per line", () => {
    const r = calculateTax([
      { description: "A", quantity: 2, unitPrice: 50, taxRate: 18 },
      { description: "B", quantity: 1, unitPrice: 10, taxRate: 5 },
    ]);
    expect(r.subtotalMinor).toBe(11000);
    expect(r.taxMinor).toBe(1800 + 50);
    expect(r.totalMinor).toBe(12850);
    expect(r.byRate.map((g) => g.rate)).toEqual([5, 18]);
  });

  it("extracts inclusive tax", () => {
    const r = calculateTax([{ description: "A", quantity: 1, unitPrice: 118, taxRate: 18 }], {
      pricesIncludeTax: true,
    });
    expect(r.lines[0]).toMatchObject({ netMinor: 10000, taxMinor: 1800, grossMinor: 11800 });
    expect(r.totalMinor).toBe(11800);
  });

  it("treats a missing rate as zero", () => {
    expect(calculateTax([{ description: "A", quantity: 1, unitPrice: 9.99 }]).totalMinor).toBe(999);
  });
});

describe("invoice pdf", () => {
  it("produces a PDF", async () => {
    const tax = calculateTax([
      { description: "Consulting", quantity: 3, unitPrice: 100, taxRate: 18 },
    ]);
    const bytes = await renderInvoicePdf({
      number: "INV-00001",
      currency: "INR",
      issuedAt: new Date("2025-01-01"),
      seller: { name: "Acme Pvt Ltd", taxId: "GSTIN123" },
      customer: { name: "Customer \u20B9 Co" },
      tax,
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(500);
  });
});

describe("ledger", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  let ledger: LedgerService;
  beforeAll(async () => {
    t = await createTestDb();
    ledger = new LedgerService(t.db);
    await ledger.createAccount(t.orgId, "1000", "Cash", "asset");
    await ledger.createAccount(t.orgId, "4000", "Sales", "revenue");
    await ledger.createAccount(t.orgId, "2100", "Tax payable", "liability");
  }, 60_000);
  afterAll(() => t.close());

  it("rejects unbalanced or malformed entries", () => {
    expect(() =>
      assertBalanced([
        { debit: 100, credit: 0 },
        { debit: 0, credit: 90 },
      ]),
    ).toThrow(/balance/);
    expect(() =>
      assertBalanced([
        { debit: 100, credit: 100 },
        { debit: 0, credit: 0 },
      ]),
    ).toThrow(/exactly one/);
  });

  it("posts balanced entries and keeps the ledger balanced", async () => {
    await ledger.post(t.orgId, {
      memo: "Invoice INV-1",
      lines: [
        { account: "1000", debit: 11800 },
        { account: "4000", credit: 10000 },
        { account: "2100", credit: 1800 },
      ],
    });
    const tb = await ledger.trialBalance(t.orgId);
    expect(tb.find((r) => r.code === "1000")?.balance).toBe(11800);
    expect(tb.find((r) => r.code === "4000")?.balance).toBe(10000);
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
  });

  it("rejects unbalanced posts and unknown accounts without writing", async () => {
    await expect(
      ledger.post(t.orgId, {
        memo: "bad",
        lines: [
          { account: "1000", debit: 100 },
          { account: "4000", credit: 99 },
        ],
      }),
    ).rejects.toThrow(/balance/);
    await expect(
      ledger.post(t.orgId, {
        memo: "bad",
        lines: [
          { account: "1000", debit: 100 },
          { account: "9999", credit: 100 },
        ],
      }),
    ).rejects.toThrow(/Unknown account/);
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
  });

  it("enforces one-sided lines in the database", async () => {
    await expect(
      t.client.query(
        "insert into ledger_lines (id, entry_id, account_id, debit, credit) select 'x', e.id, a.id, 5, 5 from ledger_entries e, ledger_accounts a limit 1",
      ),
    ).rejects.toThrow();
  });

  it("reverses an entry", async () => {
    const [first] = await t.db.query.ledgerEntries.findMany({ limit: 1 });
    await ledger.reverse(t.orgId, first!.id);
    const tb = await ledger.trialBalance(t.orgId);
    expect(tb.every((r) => r.balance === 0)).toBe(true);
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
  });

  it("rejects a second reversal of the same entry, even when two race", async () => {
    const [first] = await t.db.query.ledgerEntries.findMany({
      where: (e, { isNull }) => isNull(e.reversalOf),
      limit: 1,
    });
    await expect(ledger.reverse(t.orgId, first!.id)).rejects.toThrow(/already reversed/);
    const before = await t.db.query.ledgerEntries.findMany();

    const fresh = await ledger.post(t.orgId, {
      memo: "race",
      lines: [
        { account: "1000", debit: 50 },
        { account: "4000", credit: 50 },
      ],
    });
    const results = await Promise.allSettled([
      ledger.reverse(t.orgId, fresh.id),
      ledger.reverse(t.orgId, fresh.id),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await t.db.query.ledgerEntries.findMany()).length).toBe(before.length + 2);
  });

  it("keeps currencies apart in the trial balance and balance check", async () => {
    await ledger.post(t.orgId, {
      memo: "USD sale",
      currency: "USD",
      lines: [
        { account: "1000", debit: 700 },
        { account: "4000", credit: 700 },
      ],
    });
    const inr = await ledger.trialBalance(t.orgId, "INR");
    const usd = await ledger.trialBalance(t.orgId, "USD");
    expect(inr.find((r) => r.code === "1000")?.debit).not.toBe(700);
    expect(usd.find((r) => r.code === "1000")?.balance).toBe(700);
    expect(await ledger.isBalanced(t.orgId)).toBe(true);
  });

  it("refuses unbalanced lines inserted with direct SQL", async () => {
    await expect(
      t.client.exec(`
        insert into ledger_entries (id, organization_id, memo) values ('bad1', '${t.orgId}', 'x');
        insert into ledger_lines (id, entry_id, account_id, debit, credit)
          select 'bl1', 'bad1', id, 10, 0 from ledger_accounts where code = '1000';
      `),
    ).rejects.toThrow(/does not balance/);
  });

  it("is append-only at the database level", async () => {
    await expect(t.client.exec("update ledger_lines set debit = debit + 1")).rejects.toThrow(
      /append-only/,
    );
    await expect(t.client.exec("update ledger_entries set memo = 'edited'")).rejects.toThrow(
      /append-only/,
    );
    await expect(t.client.exec("delete from ledger_lines")).rejects.toThrow(/append-only/);
    await expect(t.client.exec("delete from ledger_entries")).rejects.toThrow(/append-only/);
  });

  it("detects a reversal conflict by SQLSTATE and constraint, not by message text", () => {
    const pg = { code: "23505", constraint: "ledger_entries_reversal_of_idx" };
    expect(isReversalConflict(pg)).toBe(true);
    expect(isReversalConflict(new Error("failed", { cause: pg }))).toBe(true);
    expect(isReversalConflict(new Error("reversal_of_idx"))).toBe(false);
    expect(isReversalConflict({ code: "23505", constraint: "other_idx" })).toBe(false);
  });

  it("deletes an organization that has ledger accounts, entries and lines", async () => {
    await expect(t.client.exec("delete from ledger_accounts")).rejects.toThrow(/append-only/);
    // Several entries per account, so the entry and account cascade paths both have rows to hit.
    const per = await t.client.query<{ n: number }>(
      "select min(c)::int as n from (select count(*) as c from ledger_lines group by account_id) x",
    );
    expect(per.rows[0]?.n).toBeGreaterThan(1);
    await t.client.exec(`delete from organization where id = '${t.orgId}'`);
    for (const table of ["ledger_lines", "ledger_entries", "ledger_accounts"]) {
      const r = await t.client.query<{ n: number }>(`select count(*)::int as n from ${table}`);
      expect(r.rows[0]?.n).toBe(0);
    }
  });
});
