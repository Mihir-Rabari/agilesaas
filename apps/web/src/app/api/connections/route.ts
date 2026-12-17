import { z } from "zod";
import { getAudit, getIntegrations, getSession, clientIp } from "@/lib/server";

export const dynamic = "force-dynamic";

const body = z.object({ authConfigId: z.string().min(1).max(200) });

export async function GET(req: Request): Promise<Response> {
  const provider = getIntegrations();
  if (!provider)
    return Response.json({ error: "Integrations are not configured" }, { status: 503 });
  const session = await getSession(req.headers);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({ connections: await provider.listConnections(session.user.id) });
}

export async function POST(req: Request): Promise<Response> {
  const provider = getIntegrations();
  if (!provider)
    return Response.json({ error: "Integrations are not configured" }, { status: 503 });
  const session = await getSession(req.headers);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });

  const callbackUrl = new URL("/dashboard/connections", req.url).toString();
  const result = await provider.connect(session.user.id, parsed.data.authConfigId, callbackUrl);
  await getAudit().log({
    actorId: session.user.id,
    action: "integration.connect_started",
    resource: "integration",
    resourceId: parsed.data.authConfigId,
    ip: clientIp(req),
  });
  return Response.json(result);
}
