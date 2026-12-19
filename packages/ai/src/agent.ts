import { generateText, isStepCount, streamText, type LanguageModel, type ModelMessage } from "ai";
import { AI_TELEMETRY } from "./telemetry";
import { ToolRegistry, type ToolContext } from "./tools";

export interface AgentOptions {
  model: LanguageModel;
  system: string;
  registry: ToolRegistry;
  /** Max tool-call round trips per request. */
  maxSteps?: number;
}

export interface Agent {
  run(messages: ModelMessage[], ctx?: ToolContext): Promise<{ text: string; steps: number }>;
  stream(messages: ModelMessage[], ctx?: ToolContext): ReturnType<typeof streamText>;
}

/** Provider-agnostic agent: a model, a system prompt, and a tool registry. */
export function createAgent(options: AgentOptions): Agent {
  const maxSteps = options.maxSteps ?? 5;
  const base = (ctx: ToolContext) => ({
    model: options.model,
    instructions: options.system,
    tools: options.registry.toAiTools(ctx),
    stopWhen: isStepCount(maxSteps),
    telemetry: AI_TELEMETRY,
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
export function createExampleAgent(model: LanguageModel, registry: ToolRegistry): Agent {
  return createAgent({
    model,
    registry,
    system:
      "You are a concise assistant. Use the available tools when they help answer the question.",
  });
}
