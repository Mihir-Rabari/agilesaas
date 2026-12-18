import { DrizzleCrm, contactInput } from "@agilesaas/crm";
import { clientIp, getAudit, getDb } from "@/lib/server";
import { WRITE_ROLES, readJson, requireOrg } from "@/lib/org-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "crm-read");
  if (ctx instanceof Response) return ctx;
  const search = new URL(req.url).searchParams.get("q")?.slice(0, 100) ?? undefined;
  const contacts = await new DrizzleCrm(getDb().db).listContacts(ctx.orgId, { search });
  return Response.json({ contacts });
}

export async function POST(req: Request): Promise<Response> {
  const ctx = await requireOrg(req, "crm-write", { limit: 30, windowMs: 60_000 }, WRITE_ROLES);
  if (ctx instanceof Response) return ctx;
  const parsed = contactInput.safeParse(await readJson(req));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const contact = await new DrizzleCrm(getDb().db).createContact(ctx.orgId, parsed.data);
  await getAudit().log({
    actorId: ctx.userId,
    action: "crm.contact_created",
    resource: "crm_contact",
    resourceId: contact.id,
    metadata: { orgId: ctx.orgId },
    ip: clientIp(req),
  });
  return Response.json({ contact }, { status: 201 });
}
