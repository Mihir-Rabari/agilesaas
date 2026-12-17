import { z } from "zod";
import type { Agent } from "./agent";
import type { ToolContext } from "./tools";

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
    .min(1)
    .max(100),
});

export interface ChatRouteOptions {
  agent: Agent;
  /** Resolve the caller (session). Return null to reject with 401. */
  authorize: (req: Request) => Promise<ToolContext | null> | ToolContext | null;
}

/**
 * Streaming chat handler usable as a Next.js route: `export const POST = chatRoute({...})`.
 * Speaks the AI SDK data stream protocol, so `useChat` works out of the box.
 */
export function chatRoute({ agent, authorize }: ChatRouteOptions) {
  return async function POST(req: Request): Promise<Response> {
    const ctx = await authorize(req);
    if (!ctx) return Response.json({ error: "unauthorized" }, { status: 401 });

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return Response.json({ error: "invalid json" }, { status: 400 });
    }
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return Response.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
    }
    return agent.stream(parsed.data.messages, ctx).toDataStreamResponse();
  };
}
