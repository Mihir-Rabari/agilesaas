import { schema, type AnyDatabase } from "@agilesaas/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { fromMinor, toMinor } from "./money";

const { erpInvoices } = schema;

export const lineItem = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
});

export const invoiceInput = z.object({
  contactId: z.string().optional(),
  currency: z.string().length(3).default("INR"),
  lineItems: z.array(lineItem).min(1),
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

export function computeTotal(items: z.infer<typeof lineItem>[]): string {
  return fromMinor(
    items.reduce((sum, i) => sum + Math.round(i.quantity * toMinor(i.unitPrice)), 0),
  );
}

/** SCAFFOLD: minimal invoicing. No tax, PDF or numbering schemes beyond a per-org sequence. */
export class InvoiceService {
  constructor(private db: AnyDatabase) {}

  async create(orgId: string, input: InvoiceInput) {
    const data = invoiceInput.parse(input);
    const [{ count }] = (await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(erpInvoices)
      .where(eq(erpInvoices.organizationId, orgId))) as [{ count: number }];
    const number = `INV-${String(count + 1).padStart(5, "0")}`;
    const [row] = await this.db
      .insert(erpInvoices)
      .values({
        organizationId: orgId,
        number,
        contactId: data.contactId,
        currency: data.currency,
        lineItems: data.lineItems,
        total: computeTotal(data.lineItems),
      })
      .returning();
    return row!;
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
