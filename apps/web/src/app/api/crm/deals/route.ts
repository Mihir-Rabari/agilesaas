import { DEAL_STAGES, DrizzleCrm, dealInput, type DealStage } from "@agilesaas/crm";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "crm-read");
  if (ctx instanceof Response) return ctx;
  const stage = new URL(req.url).searchParams.get("stage");
  if (stage && !(DEAL_STAGES as readonly string[]).includes(stage)) {
    return Response.json({ error: "invalid stage" }, { status: 400 });
  }
  const deals = await new DrizzleCrm(getDb().db).listDeals(ctx.orgId, {
    stage: (stage as DealStage | null) ?? undefined,
  });
  return Response.json({ deals });
}

export async function POST(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "crm-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = dealInput.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  let deal;
  try {
    deal = await new DrizzleCrm(getDb().db).createDeal(ctx.orgId, parsed.data);
  } catch (err) {
    // Only the contact ownership check is a client error. Anything else is a server fault.
    if (err instanceof Error && err.message === "Contact not found in this organization") {
      return Response.json({ error: "contact not found" }, { status: 400 });
    }
    throw err;
  }
  await getAudit().log({
    actorId: ctx.userId,
    action: "crm.deal_created",
    resource: "crm_deal",
    resourceId: deal.id,
    metadata: { orgId: ctx.orgId },
    ip: clientIp(req),
  });
  return Response.json({ deal }, { status: 201 });
}
