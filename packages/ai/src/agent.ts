import { generateText, streamText, type CoreMessage, type LanguageModelV1 } from "ai";
import { ToolRegistry, type ToolContext } from "./tools";

export interface AgentOptions {
  model: LanguageModelV1;
  system: string;
  registry: ToolRegistry;
  /** Max tool-call round trips per request. */
  maxSteps?: number;
}

export interface Agent {
  run(messages: CoreMessage[], ctx?: ToolContext): Promise<{ text: string; steps: number }>;
  stream(messages: CoreMessage[], ctx?: ToolContext): ReturnType<typeof streamText>;
}

/** Provider-agnostic agent: a model, a system prompt, and a tool registry. */
export function createAgent(options: AgentOptions): Agent {
  const maxSteps = options.maxSteps ?? 5;
  const base = (ctx: ToolContext) => ({
    model: options.model,
    system: options.system,
    tools: options.registry.toAiTools(ctx),
    maxSteps,
  });
  return {
    async run(messages, ctx = {}) {
      const result = await generateText({ ...base(ctx), messages });
      return { text: result.text, steps: result.steps.length };
    },
    stream(messages, ctx = {}) {
      return streamText({ ...base(ctx), messages });
    },
  };
}

/** Example agent wired to the example tools. */
export function createExampleAgent(model: LanguageModelV1, registry: ToolRegistry): Agent {
  return createAgent({
    model,
    registry,
    system:
      "You are a concise assistant. Use the available tools when they help answer the question.",
  });
}
