import { convertToModelMessages, createUIMessageStreamResponse, toUIMessageStream } from "ai";
import { z } from "zod";
import type { Agent } from "./agent";
import type { ToolContext } from "./tools";

const textPart = z.object({ type: z.literal("text"), text: z.string().max(20_000) });

/**
 * Accepts UI messages from `useChat`. Only plain text parts are trusted: any other part
 * (tool results, files, reasoning) is dropped so a client cannot forge tool output.
 */
const bodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        parts: z
          .array(z.union([textPart, z.looseObject({ type: z.string() }).transform(() => null)]))
          .max(50)
          .transform((parts) => parts.filter((p): p is z.infer<typeof textPart> => p !== null)),
      }),
    )
    .min(1)
    .max(100),
});

export interface ChatRouteOptions {
  agent: Agent;
  /** Resolve the caller (session). Return null to reject with 401. */
  authorize: (req: Request) => Promise<ToolContext | null> | ToolContext | null;
}

export interface ChatRequestHooks {
  /**
   * Called at most once when the response stream fails after it started: the model or a tool
   * raised an error (sent to the client as an error chunk) or the stream threw. Not called when
   * the client disconnects, because the model call is already paid for and a script could abort
   * over and over for free usage. Not called after a tool call started, because a tool may have
   * written data and the message did real work.
   */
  onStreamFailure?: () => void | Promise<void>;
}

/**
 * Passes chunks through and reports a failure once. The AI SDK sends model errors as an error
 * chunk inside a 200 response, so the HTTP status alone cannot tell a failed answer from a good one.
 */
function watchStream<T>(source: ReadableStream<T>, onFailure: () => void | Promise<void>) {
  const reader = source.getReader();
  let failed = false;
  let toolStarted = false;
  const fail = async () => {
    if (failed || toolStarted) return;
    failed = true;
    await Promise.resolve(onFailure()).catch(() => {});
  };
  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) return controller.close();
        const type = (value as { type?: string } | undefined)?.type;
        if (type?.startsWith("tool-")) toolStarted = true;
        if (type === "error") await fail();
        controller.enqueue(value);
      } catch (err) {
        await fail();
        controller.error(err);
      }
    },
    async cancel(reason) {
      await reader.cancel(reason);
    },
  });
}

/**
 * Streaming chat handler usable as a Next.js route: `export const POST = chatRoute({...})`.
 * Speaks the AI SDK UI message stream protocol, so `useChat` works out of the box.
 */
export function chatRoute({ agent, authorize }: ChatRouteOptions) {
  return async function POST(req: Request, hooks: ChatRequestHooks = {}): Promise<Response> {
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
    const messages = await convertToModelMessages(parsed.data.messages);
    const result = agent.stream(messages, ctx);
    const stream = toUIMessageStream({ stream: result.stream });
    return createUIMessageStreamResponse({
      stream: hooks.onStreamFailure ? watchStream(stream, hooks.onStreamFailure) : stream,
    });
  };
}
