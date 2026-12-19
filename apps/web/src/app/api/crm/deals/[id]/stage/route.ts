import { DEAL_STAGES, DrizzleCrm } from "@agilesaas/crm";
import { z } from "zod";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

const body = z.object({ stage: z.enum(DEAL_STAGES) });

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const ctx = await requireOrg(req, "crm-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const { id } = await params;
  const deal = await new DrizzleCrm(getDb().db).moveDeal(ctx.orgId, id, parsed.data.stage);
  if (!deal) return Response.json({ error: "not found" }, { status: 404 });
  await getAudit().log({
    actorId: ctx.userId,
    action: "crm.deal_stage_changed",
    resource: "crm_deal",
    resourceId: deal.id,
    metadata: { orgId: ctx.orgId, stage: parsed.data.stage },
    ip: clientIp(req),
  });
  return Response.json({ deal });
}
