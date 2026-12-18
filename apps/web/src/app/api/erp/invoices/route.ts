import { CONTACT_NOT_FOUND, InvoiceService, invoiceInput } from "@agilesaas/erp";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "erp-read");
  if (ctx instanceof Response) return ctx;
  return Response.json({ invoices: await new InvoiceService(getDb().db).list(ctx.orgId) });
}

export async function POST(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "erp-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = invoiceInput.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  let invoice;
  try {
    invoice = await new InvoiceService(getDb().db).create(ctx.orgId, parsed.data);
  } catch (err) {
    if (err instanceof Error && err.message === CONTACT_NOT_FOUND) {
      return Response.json({ error: "contact not found" }, { status: 400 });
    }
    throw err;
  }
  await getAudit().log({
    actorId: ctx.userId,
    action: "erp.invoice_created",
    resource: "erp_invoice",
    resourceId: invoice.id,
    metadata: { orgId: ctx.orgId, total: invoice.total },
    ip: clientIp(req),
  });
  return Response.json({ invoice }, { status: 201 });
}
