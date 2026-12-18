import { InventoryService } from "@agilesaas/erp";
import { z } from "zod";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

const body = z.object({
  sku: z.string().min(1).max(100),
  delta: z.number().int().min(-1_000_000).max(1_000_000),
});

export async function POST(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "erp-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  let item;
  try {
    item = await new InventoryService(getDb().db).adjust(
      ctx.orgId,
      parsed.data.sku,
      parsed.data.delta,
    );
  } catch (err) {
    if (err instanceof Error && err.message === "Unknown SKU or insufficient stock") {
      return Response.json({ error: "unknown sku or insufficient stock" }, { status: 409 });
    }
    throw err;
  }
  await getAudit().log({
    actorId: ctx.userId,
    action: "erp.inventory_adjusted",
    resource: "erp_inventory_item",
    resourceId: item.id,
    metadata: { orgId: ctx.orgId, sku: item.sku, delta: parsed.data.delta },
    ip: clientIp(req),
  });
  return Response.json({ item });
}
