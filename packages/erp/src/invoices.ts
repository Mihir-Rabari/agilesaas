import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { LedgerService } from "./ledger";
import { fromMinor, toMinor } from "./money";
import { calculateTax } from "./tax";

const { crmContacts, erpInvoices, ledgerEntries } = schema;

export const CONTACT_NOT_FOUND = "Contact not found in this organization";

export const lineItem = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
  /** Tax rate in percent for this line. Prices are net, tax is added on top. */
  taxRate: z.number().min(0).max(100).default(0),
});

export const invoiceInput = z.object({
  contactId: z.string().optional(),
  currency: z.string().length(3).default("INR"),
  lineItems: z.array(lineItem).min(1).max(200),
});
export type InvoiceInput = z.input<typeof invoiceInput>;

export const INVOICE_STATUSES = ["draft", "issued", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ["issued", "void"],
  issued: ["paid", "void"],
  paid: [],
  void: [],
};

/** Net total before tax. Use `calculateTax` for tax-inclusive totals. */
export function computeTotal(
  items: { description?: string; quantity: number; unitPrice: number }[],
): string {
  return fromMinor(
    items.reduce((sum, i) => sum + Math.round(i.quantity * toMinor(i.unitPrice)), 0),
  );
}

/** Account codes the invoice posting uses. Created per organization on first use. */
export const INVOICE_ACCOUNTS = {
  receivable: { code: "1100", name: "Accounts receivable", type: "asset" },
  revenue: { code: "4000", name: "Sales revenue", type: "revenue" },
  taxPayable: { code: "2100", name: "Tax payable", type: "liability" },
  cash: { code: "1000", name: "Cash and bank", type: "asset" },
} as const;

/** Reference on the posting made when an invoice is paid. The creation posting uses the bare id. */
export const paymentReference = (invoiceId: string) => `${invoiceId}:payment`;

const NUMBER_INDEX = "erp_invoices_org_number_idx";
const MAX_NUMBER_ATTEMPTS = 5;

/** Walks the cause chain for a unique violation (SQLSTATE 23505) on the invoice number index. */
export function isInvoiceNumberConflict(err: unknown): boolean {
  for (
    let e = err as Record<string, unknown> | undefined, i = 0;
    e && i < 5;
    i++, e = e.cause as never
  ) {
    if (e.code === "23505" && (e.constraint === NUMBER_INDEX || e.constraint_name === NUMBER_INDEX))
      return true;
  }
  return false;
}

/**
 * Invoicing with a per-org number sequence, line-level tax and an automatic ledger posting.
 * No numbering schemes beyond the sequence.
 */
export class InvoiceService {
  constructor(
    private db: AnyDatabase,
    private ledger: LedgerService = new LedgerService(db),
  ) {}

  /**
   * Stores the invoice with its tax totals and posts a balanced entry (debit receivable,
   * credit revenue and tax payable) in one transaction. If either write fails, neither stays.
   */
  async create(orgId: string, input: InvoiceInput) {
    const data = invoiceInput.parse(input);
    // Two concurrent creates can pick the same next number. The loser hits the unique index and
    // its transaction rolls back, so it retries and picks the next free number.
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.createOnce(orgId, data);
      } catch (err) {
        if (!isInvoiceNumberConflict(err) || attempt >= MAX_NUMBER_ATTEMPTS) throw err;
      }
    }
  }

  private async createOnce(orgId: string, data: z.output<typeof invoiceInput>) {
    const tax = calculateTax(data.lineItems);
    return this.db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as AnyDatabase;
      if (data.contactId) {
        const [contact] = await tx
          .select({ id: crmContacts.id })
          .from(crmContacts)
          .where(and(eq(crmContacts.organizationId, orgId), eq(crmContacts.id, data.contactId)));
        if (!contact) throw new Error(CONTACT_NOT_FOUND);
      }
      // Highest existing sequence plus one, so a deleted invoice never frees a number for reuse.
      const [{ last }] = (await tx
        .select({
          last: sql<number>`coalesce(max(substring(${erpInvoices.number} from 5)::int), 0)::int`,
        })
        .from(erpInvoices)
        .where(eq(erpInvoices.organizationId, orgId))) as [{ last: number }];
      const number = `INV-${String(last + 1).padStart(5, "0")}`;
      const [row] = await tx
        .insert(erpInvoices)
        .values({
          organizationId: orgId,
          number,
          contactId: data.contactId,
          currency: data.currency,
          lineItems: data.lineItems,
          subtotal: fromMinor(tax.subtotalMinor),
          taxTotal: fromMinor(tax.taxMinor),
          total: fromMinor(tax.totalMinor),
        })
        .returning();
      if (tax.totalMinor > 0) {
        const { receivable, revenue, taxPayable } = INVOICE_ACCOUNTS;
        for (const a of [receivable, revenue, taxPayable]) {
          await this.ledger.ensureAccount(orgId, a.code, a.name, a.type, tx);
        }
        const lines = [
          { account: receivable.code, debit: tax.totalMinor },
          { account: revenue.code, credit: tax.subtotalMinor },
          ...(tax.taxMinor > 0 ? [{ account: taxPayable.code, credit: tax.taxMinor }] : []),
        ];
        await this.ledger.postWithin(tx, orgId, {
          memo: `Invoice ${number}`,
          currency: data.currency,
          reference: row!.id,
          lines,
        });
      }
      return row!;
    });
  }

  async get(orgId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(erpInvoices)
      .where(and(eq(erpInvoices.organizationId, orgId), eq(erpInvoices.id, id)));
    return row ?? null;
  }

  list(orgId: string) {
    return this.db
      .select()
      .from(erpInvoices)
      .where(eq(erpInvoices.organizationId, orgId))
      .orderBy(desc(erpInvoices.createdAt));
  }

  /**
   * Moves an invoice along draft -> issued -> paid, or to void from draft or issued. Paying
   * posts debit cash, credit receivable for the total, and voiding posts a reversing ledger entry
   * for the invoice posting, both in the same transaction as the status change. Returns null
   * when the invoice is not in this organization. Throws on a move the status graph forbids.
   */
  async transition(orgId: string, id: string, to: InvoiceStatus) {
    return this.db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as AnyDatabase;
      const [current] = await tx
        .select()
        .from(erpInvoices)
        .where(and(eq(erpInvoices.organizationId, orgId), eq(erpInvoices.id, id)));
      if (!current) return null;
      if (!TRANSITIONS[current.status as InvoiceStatus]?.includes(to)) {
        throw new Error(`Cannot move invoice from ${current.status} to ${to}`);
      }
      // The status in the where clause stops two concurrent moves from both succeeding.
      const [row] = await tx
        .update(erpInvoices)
        .set({ status: to, issuedAt: to === "issued" ? new Date() : current.issuedAt })
        .where(and(eq(erpInvoices.id, id), eq(erpInvoices.status, current.status)))
        .returning();
      if (!row) throw new Error(`Cannot move invoice from ${current.status} to ${to}`);
      if (to === "void") {
        // Invoices with a zero total have no posting to reverse.
        const [posting] = await tx
          .select({ id: ledgerEntries.id })
          .from(ledgerEntries)
          .where(
            and(
              eq(ledgerEntries.organizationId, orgId),
              eq(ledgerEntries.reference, id),
              isNull(ledgerEntries.reversalOf),
            ),
          )
          .orderBy(ledgerEntries.createdAt)
          .limit(1);
        if (posting) await new LedgerService(tx).reverse(orgId, posting.id);
      }
      if (to === "paid" && row.total && Number(row.total) > 0) {
        // Full payment only: clears the receivable the creation posting opened.
        const { cash, receivable } = INVOICE_ACCOUNTS;
        const totalMinor = toMinor(Number(row.total));
        for (const a of [cash, receivable]) {
          await this.ledger.ensureAccount(orgId, a.code, a.name, a.type, tx);
        }
        await this.ledger.postWithin(tx, orgId, {
          memo: `Payment for invoice ${row.number}`,
          currency: row.currency,
          reference: paymentReference(id),
          lines: [
            { account: cash.code, debit: totalMinor },
            { account: receivable.code, credit: totalMinor },
          ],
        });
      }
      return row;
    });
  }
}
