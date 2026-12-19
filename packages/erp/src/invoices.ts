import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { LedgerService } from "./ledger";
import { fromMinor, toMinor } from "./money";
import { calculateTax } from "./tax";

const { crmContacts, erpInvoices, erpInvoicePayments, ledgerEntries } = schema;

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

export const INVOICE_STATUSES = ["draft", "issued", "partially_paid", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ["issued", "void"],
  // Voiding is blocked once any payment exists. There is no refund flow, so a paid or partly
  // paid invoice stays on the books. Move to partially_paid and paid only by recording payments.
  issued: ["partially_paid", "paid", "void"],
  partially_paid: ["paid"],
  paid: [],
  void: [],
};

export const PAYMENT_METHODS = ["cash", "bank_transfer", "card", "upi", "cheque", "other"] as const;

export const paymentInput = z.object({
  /** Decimal amount in the invoice currency, at most two decimals, above zero. */
  amount: z
    .number()
    .positive()
    .max(1_000_000_000)
    .refine((n) => Math.abs(toMinor(n) / 100 - n) < 1e-9, "At most two decimal places"),
  method: z.enum(PAYMENT_METHODS).default("other"),
  reference: z.string().max(200).optional(),
  paidAt: z.coerce.date().optional(),
});
export type PaymentInput = z.input<typeof paymentInput>;

export const OVERPAYMENT = "Payment exceeds the outstanding amount";
export const NOT_PAYABLE = "Cannot record a payment on an invoice that is";

/** Paid and outstanding amounts derived from the payment rows, as decimal strings. */
export function balanceOf(total: string, paidMinor: number) {
  const totalMinor = toMinor(Number(total));
  return { paid: fromMinor(paidMinor), outstanding: fromMinor(totalMinor - paidMinor) };
}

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
    if (!row) return null;
    const paid = await this.paidMinor(this.db, orgId, [id]);
    return { ...row, ...balanceOf(row.total, paid.get(id) ?? 0) };
  }

  async list(orgId: string) {
    const rows = await this.db
      .select()
      .from(erpInvoices)
      .where(eq(erpInvoices.organizationId, orgId))
      .orderBy(desc(erpInvoices.createdAt));
    const paid = await this.paidMinor(
      this.db,
      orgId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => ({ ...r, ...balanceOf(r.total, paid.get(r.id) ?? 0) }));
  }

  /** Payments recorded against one invoice, oldest first. Empty when the invoice is not in the org. */
  listPayments(orgId: string, invoiceId: string) {
    return this.db
      .select()
      .from(erpInvoicePayments)
      .where(
        and(
          eq(erpInvoicePayments.organizationId, orgId),
          eq(erpInvoicePayments.invoiceId, invoiceId),
        ),
      )
      .orderBy(erpInvoicePayments.paidAt, erpInvoicePayments.createdAt);
  }

  private async paidMinor(db: AnyDatabase, orgId: string, ids: string[]) {
    const out = new Map<string, number>();
    if (ids.length === 0) return out;
    const rows = await db
      .select({
        id: erpInvoicePayments.invoiceId,
        paid: sql<string>`coalesce(sum(${erpInvoicePayments.amount}), 0)::text`,
      })
      .from(erpInvoicePayments)
      .where(
        and(
          eq(erpInvoicePayments.organizationId, orgId),
          inArray(erpInvoicePayments.invoiceId, ids),
        ),
      )
      .groupBy(erpInvoicePayments.invoiceId);
    for (const r of rows) out.set(r.id, toMinor(Number(r.paid)));
    return out;
  }

  /**
   * Records a payment and posts debit cash, credit receivable for exactly that amount. The invoice
   * row is locked (SELECT ... FOR UPDATE) for the whole transaction, so two payments racing past
   * the outstanding amount are serialized and the second one is rejected. The invoice becomes
   * partially_paid, or paid once the payments add up to the total. Only issued and partially_paid
   * invoices accept payments. Returns null when the invoice is not in this organization.
   */
  async recordPayment(orgId: string, id: string, input: PaymentInput) {
    const data = paymentInput.parse(input);
    return this.db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as AnyDatabase;
      const invoice = await this.lock(tx, orgId, id);
      if (!invoice) return null;
      return this.payIn(tx, orgId, invoice, toMinor(data.amount), data);
    });
  }

  private async lock(tx: AnyDatabase, orgId: string, id: string) {
    const [row] = await tx
      .select()
      .from(erpInvoices)
      .where(and(eq(erpInvoices.organizationId, orgId), eq(erpInvoices.id, id)))
      .for("update");
    return row;
  }

  private async payIn(
    tx: AnyDatabase,
    orgId: string,
    invoice: typeof erpInvoices.$inferSelect,
    amountMinor: number,
    data: Pick<z.output<typeof paymentInput>, "method" | "reference" | "paidAt">,
  ) {
    if (invoice.status !== "issued" && invoice.status !== "partially_paid") {
      throw new Error(`${NOT_PAYABLE} ${invoice.status}`);
    }
    const paid = (await this.paidMinor(tx, orgId, [invoice.id])).get(invoice.id) ?? 0;
    const outstanding = toMinor(Number(invoice.total)) - paid;
    if (amountMinor > outstanding) throw new Error(OVERPAYMENT);
    const { cash, receivable } = INVOICE_ACCOUNTS;
    for (const a of [cash, receivable]) {
      await this.ledger.ensureAccount(orgId, a.code, a.name, a.type, tx);
    }
    const entry = await this.ledger.postWithin(tx, orgId, {
      memo: `Payment for invoice ${invoice.number}`,
      currency: invoice.currency,
      reference: paymentReference(invoice.id),
      lines: [
        { account: cash.code, debit: amountMinor },
        { account: receivable.code, credit: amountMinor },
      ],
    });
    const [payment] = await tx
      .insert(erpInvoicePayments)
      .values({
        organizationId: orgId,
        invoiceId: invoice.id,
        amount: fromMinor(amountMinor),
        method: data.method,
        reference: data.reference,
        paidAt: data.paidAt ?? new Date(),
        ledgerEntryId: entry.id,
      })
      .returning();
    const settled = amountMinor === outstanding;
    const [row] = await tx
      .update(erpInvoices)
      .set({ status: settled ? "paid" : "partially_paid" })
      .where(eq(erpInvoices.id, invoice.id))
      .returning();
    return {
      invoice: { ...row!, ...balanceOf(row!.total, paid + amountMinor) },
      payment: payment!,
    };
  }

  /**
   * Moves an invoice along draft -> issued, to void from draft or issued, or to paid. Moving to
   * paid records one payment for the whole outstanding amount (method other), so the ledger posting
   * is the same as recordPayment. partially_paid is only reached through recordPayment. Voiding
   * posts a reversing ledger entry for the invoice posting in the same transaction, and is refused
   * once any payment exists. Returns null when the invoice is not in this organization. Throws on a
   * move the status graph forbids.
   */
  async transition(orgId: string, id: string, to: InvoiceStatus) {
    return this.db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as AnyDatabase;
      const current = await this.lock(tx, orgId, id);
      if (!current) return null;
      const from = current.status as InvoiceStatus;
      if (to === "partially_paid" || !TRANSITIONS[from]?.includes(to)) {
        throw new Error(`Cannot move invoice from ${current.status} to ${to}`);
      }
      if (to === "paid" && Number(current.total) > 0) {
        const paid = (await this.paidMinor(tx, orgId, [id])).get(id) ?? 0;
        const outstanding = toMinor(Number(current.total)) - paid;
        const res = await this.payIn(tx, orgId, current, outstanding, { method: "other" });
        return res.invoice;
      }
      const [row] = await tx
        .update(erpInvoices)
        .set({ status: to, issuedAt: to === "issued" ? new Date() : current.issuedAt })
        .where(eq(erpInvoices.id, id))
        .returning();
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
      return row!;
    });
  }
}
