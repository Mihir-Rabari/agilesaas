import { trace } from "@opentelemetry/api";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ToolRegistry, createExampleAgent, registerAiTelemetry } from "../src";

const PROMPT = "my-secret-prompt-text";
const ANSWER = "my-secret-model-answer";

describe("AI SDK tracing", () => {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });

  beforeAll(() => {
    trace.setGlobalTracerProvider(provider);
    registerAiTelemetry();
  });
  afterAll(async () => {
    await provider.shutdown();
    trace.disable();
  });

  it("emits spans for a model call and leaves out prompts and answers", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "text" as const, text: ANSWER }],
        finishReason: { unified: "stop" as const, raw: undefined },
        usage: {
          inputTokens: { total: 3, noCache: 3, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 4, text: 4, reasoning: undefined },
        },
        warnings: [],
      }),
    });
    const agent = createExampleAgent(model, new ToolRegistry());
    const out = await agent.run([{ role: "user", content: PROMPT }]);
    expect(out.text).toBe(ANSWER);

    const spans = exporter.getFinishedSpans();
    expect(spans.map((s) => s.name)).toContain("chat mock-model-id");
    const dump = JSON.stringify(spans.map((s) => ({ n: s.name, a: s.attributes, e: s.events })));
    expect(dump).not.toContain(PROMPT);
    expect(dump).not.toContain(ANSWER);
  });
});
