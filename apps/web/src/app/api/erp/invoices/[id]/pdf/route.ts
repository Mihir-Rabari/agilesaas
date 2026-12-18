import { schema } from "@agilesaas/db";
import { DrizzleCrm } from "@agilesaas/crm";
import { InvoiceService, calculateTax, renderInvoicePdf, type TaxableLine } from "@agilesaas/erp";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server";
import { requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const ctx = await requireOrg(req, "erp-pdf", { limit: 20, windowMs: 60_000 });
  if (ctx instanceof Response) return ctx;
  const { id } = await params;
  const db = getDb().db;
  const invoice = await new InvoiceService(db).get(ctx.orgId, id);
  if (!invoice) return Response.json({ error: "not found" }, { status: 404 });
  const [org] = await db
    .select({ name: schema.organization.name })
    .from(schema.organization)
    .where(eq(schema.organization.id, ctx.orgId));
  const contact = invoice.contactId
    ? await new DrizzleCrm(db).getContact(ctx.orgId, invoice.contactId)
    : null;
  const pdf = await renderInvoicePdf({
    number: invoice.number,
    currency: invoice.currency,
    issuedAt: invoice.issuedAt,
    seller: { name: org?.name ?? "Seller" },
    customer: { name: contact?.name ?? "Customer" },
    tax: calculateTax(invoice.lineItems as TaxableLine[]),
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${invoice.number}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
