import {
  ToolRegistry,
  chatRoute,
  createExampleAgent,
  registerExampleTools,
  resolveModel,
} from "@agilesaas/ai";
import { featureFlags, getEnv } from "@agilesaas/config";
import { getSession, rateLimit } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let handler: ((req: Request) => Promise<Response>) | undefined;

function build() {
  const env = getEnv();
  const agent = createExampleAgent(
    resolveModel({ provider: env.AI_PROVIDER, model: env.AI_MODEL, region: env.AWS_REGION }),
    registerExampleTools(new ToolRegistry()),
  );
  return chatRoute({
    agent,
    authorize: async (req) => {
      const session = await getSession(req.headers);
      if (!session) return null;
      // The organization plugin adds activeOrganizationId. The plugin list is built at runtime, so
      // the session type does not carry it.
      const { activeOrganizationId } = session.session as { activeOrganizationId?: string | null };
      return { userId: session.user.id, orgId: activeOrganizationId ?? undefined };
    },
  });
}

export async function POST(req: Request): Promise<Response> {
  const env = getEnv();
  if (!featureFlags(env).ai || env.AI_PROVIDER === "none") {
    return Response.json({ error: "AI is not enabled" }, { status: 503 });
  }
  const limited = await rateLimit(req, "chat", { limit: 20, windowMs: 60_000 });
  if (limited) return limited;
  handler ??= build();
  return handler(req);
}
