import { InvoiceService, NOT_PAYABLE, OVERPAYMENT, paymentInput } from "@agilesaas/erp";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const ctx = await requireOrg(req, "erp-read");
  if (ctx instanceof Response) return ctx;
  const { id } = await params;
  const svc = new InvoiceService(getDb().db);
  const invoice = await svc.get(ctx.orgId, id);
  if (!invoice) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ invoice, payments: await svc.listPayments(ctx.orgId, id) });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const ctx = await requireOrg(req, "erp-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = paymentInput.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const { id } = await params;
  let result;
  try {
    result = await new InvoiceService(getDb().db).recordPayment(ctx.orgId, id, parsed.data);
  } catch (err) {
    if (err instanceof Error && err.message === OVERPAYMENT) {
      return Response.json({ error: "payment exceeds outstanding amount" }, { status: 422 });
    }
    if (err instanceof Error && err.message.startsWith(NOT_PAYABLE)) {
      return Response.json({ error: "invoice cannot take payments" }, { status: 409 });
    }
    throw err;
  }
  if (!result) return Response.json({ error: "not found" }, { status: 404 });
  await getAudit().log({
    actorId: ctx.userId,
    action: "erp.invoice_payment",
    resource: "erp_invoice",
    resourceId: result.invoice.id,
    metadata: {
      orgId: ctx.orgId,
      paymentId: result.payment.id,
      amount: result.payment.amount,
      status: result.invoice.status,
    },
    ip: clientIp(req),
  });
  return Response.json(result, { status: 201 });
}
