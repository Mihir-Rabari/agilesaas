import { INVOICE_STATUSES, InvoiceService, type InvoiceStatus } from "@agilesaas/erp";
import { z } from "zod";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

const body = z.object({ status: z.enum(INVOICE_STATUSES) });

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const ctx = await requireOrg(req, "erp-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const { id } = await params;
  const to: InvoiceStatus = parsed.data.status;
  let invoice;
  try {
    invoice = await new InvoiceService(getDb().db).transition(ctx.orgId, id, to);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Cannot move invoice")) {
      return Response.json({ error: "invalid transition" }, { status: 409 });
    }
    throw err;
  }
  if (!invoice) return Response.json({ error: "not found" }, { status: 404 });
  await getAudit().log({
    actorId: ctx.userId,
    action: `erp.invoice_${to}`,
    resource: "erp_invoice",
    resourceId: invoice.id,
    metadata: { orgId: ctx.orgId },
    ip: clientIp(req),
  });
  return Response.json({ invoice });
}
