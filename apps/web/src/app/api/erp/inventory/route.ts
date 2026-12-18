import { InventoryService } from "@agilesaas/erp";
import { getDb } from "@/lib/server";
import { requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "erp-read");
  if (ctx instanceof Response) return ctx;
  return Response.json({ items: await new InventoryService(getDb().db).list(ctx.orgId) });
}
