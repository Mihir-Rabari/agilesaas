import {
  ToolRegistry,
  chatRoute,
  createExampleAgent,
  registerExampleTools,
  resolveModel,
} from "@agilesaas/ai";
import { featureFlags, getEnv } from "@agilesaas/config";
import { consumeChatQuota, refundChatQuota } from "@agilesaas/db";
import { getDb, getSession, rateLimit } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let handler: ReturnType<typeof chatRoute> | undefined;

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
  const session = await getSession(req.headers);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const quota = await consumeChatQuota(getDb().db, session.user.id);
  if (!quota.allowed) {
    return Response.json(
      {
        error: `Daily chat limit reached (${quota.limit} messages on the ${quota.planId} plan). Upgrade your plan or try again tomorrow.`,
      },
      { status: 429 },
    );
  }
  // A request that fails (bad body, provider error, stream error) does not use up a message.
  // The refund goes to the day the message was counted on, which can differ after UTC midnight.
  let refunded = false;
  const refund = async () => {
    if (refunded) return;
    refunded = true;
    await refundChatQuota(getDb().db, session.user.id, quota.day).catch(() => {});
  };
  try {
    handler ??= build();
    const res = await handler(req, { onStreamFailure: refund });
    if (!res.ok) await refund();
    return res;
  } catch (err) {
    await refund();
    throw err;
  }
}
