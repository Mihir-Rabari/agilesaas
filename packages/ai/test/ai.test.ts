import { MockLanguageModelV1 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ToolNotFoundError,
  ToolRegistry,
  chatRoute,
  createExampleAgent,
  defineTool,
  registerExampleTools,
  resolveModel,
} from "../src";

describe("ToolRegistry", () => {
  it("registers, lists and executes with validation", async () => {
    const r = registerExampleTools(new ToolRegistry());
    expect(r.list().map((t) => t.name)).toEqual(["get_current_time", "add_numbers"]);
    expect(await r.execute("add_numbers", { a: 2, b: 3 })).toEqual({ sum: 5 });
    await expect(r.execute("add_numbers", { a: "x" })).rejects.toThrow();
    await expect(r.execute("nope", {})).rejects.toThrow(ToolNotFoundError);
  });

  it("rejects duplicates and passes context", async () => {
    const r = new ToolRegistry().register(
      defineTool({
        name: "whoami",
        description: "d",
        schema: z.object({}),
        execute: (_i, ctx) => ({ user: ctx.userId }),
      }),
    );
    expect(() => r.register(r.get("whoami")!)).toThrow(/already registered/);
    expect(await r.execute("whoami", {}, { userId: "u1" })).toEqual({ user: "u1" });
  });

  it("adapts to AI SDK tools", () => {
    const tools = registerExampleTools(new ToolRegistry()).toAiTools();
    expect(Object.keys(tools)).toContain("add_numbers");
    const params = tools.add_numbers!.parameters as { jsonSchema: Record<string, unknown> };
    expect(params.jsonSchema).toMatchObject({
      type: "object",
      properties: { a: { type: "number" }, b: { type: "number" } },
    });
  });
});

const textModel = (text: string) =>
  new MockLanguageModelV1({
    doGenerate: async () => ({
      rawCall: { rawPrompt: null, rawSettings: {} },
      finishReason: "stop",
      usage: { promptTokens: 1, completionTokens: 1 },
      text,
    }),
  });

describe("agent", () => {
  it("runs against a mock model", async () => {
    const agent = createExampleAgent(textModel("hello"), registerExampleTools(new ToolRegistry()));
    const out = await agent.run([{ role: "user", content: "hi" }]);
    expect(out.text).toBe("hello");
    expect(out.steps).toBe(1);
  });
});

describe("chatRoute", () => {
  const agent = createExampleAgent(textModel("x"), new ToolRegistry());
  const post = (body: unknown, authorized = true) =>
    chatRoute({ agent, authorize: () => (authorized ? { userId: "u" } : null) })(
      new Request("http://t/chat", { method: "POST", body: JSON.stringify(body) }),
    );

  it("rejects unauthorized and invalid requests", async () => {
    expect((await post({ messages: [] }, false)).status).toBe(401);
    expect((await post({ messages: [] })).status).toBe(400);
    expect((await post({ nope: 1 })).status).toBe(400);
  });
});

describe("resolveModel", () => {
  it("throws for unconfigured providers", () => {
    expect(() => resolveModel({ provider: "none", model: "m" })).toThrow(/not configured/);
  });
});
