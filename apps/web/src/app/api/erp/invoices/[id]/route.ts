import { InvoiceService } from "@agilesaas/erp";
import { getDb } from "@/lib/server";
import { requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const ctx = await requireOrg(req, "erp-read");
  if (ctx instanceof Response) return ctx;
  const { id } = await params;
  const invoice = await new InvoiceService(getDb().db).get(ctx.orgId, id);
  if (!invoice) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ invoice });
}
