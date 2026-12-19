import { InventoryService } from "@agilesaas/erp";
import { z } from "zod";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "erp-read");
  if (ctx instanceof Response) return ctx;
  return Response.json({ items: await new InventoryService(getDb().db).list(ctx.orgId) });
}

const itemInput = z.object({ sku: z.string().min(1).max(100), name: z.string().min(1).max(200) });

/** Creates the SKU, or renames it when the organization already has it. */
export async function POST(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "erp-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = itemInput.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const item = await new InventoryService(getDb().db).upsertItem(
    ctx.orgId,
    parsed.data.sku,
    parsed.data.name,
  );
  await getAudit().log({
    actorId: ctx.userId,
    action: "erp.inventory_saved",
    resource: "erp_inventory_item",
    resourceId: item.id,
    metadata: { orgId: ctx.orgId, sku: item.sku },
    ip: clientIp(req),
  });
  return Response.json({ item }, { status: 201 });
}
