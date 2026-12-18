import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { LedgerService } from "./ledger";
import { fromMinor, toMinor } from "./money";
import { calculateTax } from "./tax";

const { crmContacts, erpInvoices } = schema;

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
} as const;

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
      const [{ count }] = (await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(erpInvoices)
        .where(eq(erpInvoices.organizationId, orgId))) as [{ count: number }];
      const number = `INV-${String(count + 1).padStart(5, "0")}`;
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

  async transition(orgId: string, id: string, to: InvoiceStatus) {
    const [current] = await this.db
      .select()
      .from(erpInvoices)
      .where(and(eq(erpInvoices.organizationId, orgId), eq(erpInvoices.id, id)));
    if (!current) return null;
    if (!TRANSITIONS[current.status as InvoiceStatus]?.includes(to)) {
      throw new Error(`Cannot move invoice from ${current.status} to ${to}`);
    }
    const [row] = await this.db
      .update(erpInvoices)
      .set({ status: to, issuedAt: to === "issued" ? new Date() : current.issuedAt })
      .where(eq(erpInvoices.id, id))
      .returning();
    return row ?? null;
  }
}
