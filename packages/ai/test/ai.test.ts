import { asSchema } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { simulateReadableStream } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ToolNotFoundError,
  ToolScopeError,
  ToolUnscopedError,
  TOOL_SCOPES,
  ToolRegistry,
  chatRoute,
  createExampleAgent,
  defineTool,
  registerExampleTools,
  registerModelProvider,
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

  it("enforces requiredScope when the context carries scopes", async () => {
    const r = new ToolRegistry().register(
      defineTool({
        name: "write",
        description: "d",
        schema: z.object({}),
        requiredScope: "tools:write",
        execute: () => "ok",
      }),
    );
    await expect(r.execute("write", {}, { extra: { scopes: [] } })).rejects.toThrow(ToolScopeError);
    await expect(r.execute("write", {}, { extra: { scopes: ["tools:read"] } })).rejects.toThrow(
      /tools:write/,
    );
    await expect(r.execute("write", {}, { extra: { scopes: "tools:write" } })).rejects.toThrow(
      ToolScopeError,
    );
    expect(await r.execute("write", {}, { extra: { scopes: ["tools:write"] } })).toBe("ok");
    // In-process callers without scopes are trusted.
    expect(await r.execute("write", {})).toBe("ok");
  });

  it("rejects a registry with an unscoped tool for MCP but still runs it in process", async () => {
    const r = new ToolRegistry().register(
      defineTool({ name: "open", description: "d", schema: z.object({}), execute: () => "ok" }),
    );
    expect(r.unscopedTools()).toEqual(["open"]);
    expect(() => r.assertAllScoped()).toThrow(ToolUnscopedError);
    // In-process (AI chat) calls carry no scopes and keep working.
    expect(await r.execute("open", {})).toBe("ok");
    // A scoped caller never reaches an unlabeled tool, even with every scope.
    await expect(
      r.execute("open", {}, { extra: { scopes: ["tools:read", "tools:write"] } }),
    ).rejects.toThrow(ToolScopeError);
    expect(() => registerExampleTools(new ToolRegistry()).assertAllScoped()).not.toThrow();
  });

  it("requires tools:read on the example tools", async () => {
    const r = registerExampleTools(new ToolRegistry());
    expect(r.get("add_numbers")!.requiredScope).toBe(TOOL_SCOPES.read);
    expect(r.get("get_current_time")!.requiredScope).toBe("tools:read");
    const args = { a: 1, b: 2 };
    await expect(r.execute("add_numbers", args, { extra: { scopes: [] } })).rejects.toThrow(
      ToolScopeError,
    );
    await expect(
      r.execute("add_numbers", args, { extra: { scopes: ["tools:read"] } }),
    ).resolves.toEqual({
      sum: 3,
    });
    await expect(r.execute("add_numbers", args)).resolves.toEqual({ sum: 3 });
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

  it("adapts to AI SDK tools", async () => {
    const tools = registerExampleTools(new ToolRegistry()).toAiTools();
    expect(Object.keys(tools)).toContain("add_numbers");
    // The Zod 4 schema is handed to the SDK as is; the SDK converts it to JSON Schema.
    const schema = await asSchema(tools.add_numbers!.inputSchema).jsonSchema;
    expect(schema).toMatchObject({
      type: "object",
      properties: { a: { type: "number" }, b: { type: "number" } },
    });
  });
});

const textModel = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text" as const, text }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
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

describe("chatRoute streaming", () => {
  const streamModel = new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start" as const, id: "t1" },
          { type: "text-delta" as const, id: "t1", delta: "hey" },
          { type: "text-end" as const, id: "t1" },
          {
            type: "finish" as const,
            finishReason: { unified: "stop" as const, raw: undefined },
            usage: {
              inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
              outputTokens: { total: 1, text: 1, reasoning: undefined },
            },
          },
        ],
      }),
    }),
  });

  it("streams UI messages and drops non-text parts from the client", async () => {
    const agent = createExampleAgent(streamModel, registerExampleTools(new ToolRegistry()));
    const body = {
      messages: [
        {
          role: "user",
          parts: [
            { type: "text", text: "hi" },
            { type: "tool-add_numbers", state: "output-available", output: { sum: 999 } },
          ],
        },
      ],
    };
    const res = await chatRoute({ agent, authorize: () => ({ userId: "u" }) })(
      new Request("http://t/chat", { method: "POST", body: JSON.stringify(body) }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("hey");
    const prompt = JSON.stringify(streamModel.doStreamCalls[0]!.prompt);
    expect(prompt).toContain("hi");
    expect(prompt).not.toContain("999");
  });
});

describe("chatRoute stream failure hook", () => {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  };
  const modelWith = (chunks: unknown[]) =>
    new MockLanguageModelV4({
      doStream: async () => ({ stream: simulateReadableStream({ chunks: chunks as never[] }) }),
    });
  const ok = [
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: "hey" },
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
  ];
  const body = { messages: [{ role: "user", parts: [{ type: "text", text: "hi" }] }] };
  const call = (model: MockLanguageModelV4, onStreamFailure: () => void) =>
    chatRoute({
      agent: createExampleAgent(model, new ToolRegistry()),
      authorize: () => ({ userId: "u" }),
    })(new Request("http://t/chat", { method: "POST", body: JSON.stringify(body) }), {
      onStreamFailure,
    });

  it("does not fire for a good answer", async () => {
    let n = 0;
    const res = await call(modelWith(ok), () => void n++);
    await res.text();
    expect(n).toBe(0);
  });

  it("fires once when the model errors after the stream started", async () => {
    let n = 0;
    const res = await call(
      modelWith([
        { type: "text-start", id: "t" },
        { type: "error", error: new Error("boom") },
      ]),
      () => void n++,
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("error");
    expect(n).toBe(1);
  });

  it("fires when the client aborts before any text and not after text", async () => {
    let early = 0;
    const slow = new MockLanguageModelV4({
      doStream: async () => ({ stream: new ReadableStream({ start() {} }) }),
    });
    const res = await call(slow, () => void early++);
    const reader = res.body!.getReader();
    const pending = reader.read();
    await reader.cancel();
    await pending.catch(() => {});
    expect(early).toBe(1);

    let late = 0;
    // Sends text, then stays open so the client can stop mid-answer.
    const partial = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(c) {
            c.enqueue({ type: "text-start", id: "t" });
            c.enqueue({ type: "text-delta", id: "t", delta: "hey" });
          },
        }),
      }),
    });
    const res2 = await call(partial, () => void late++);
    const r2 = res2.body!.getReader();
    const dec = new TextDecoder();
    let text = "";
    while (!text.includes("hey")) {
      const { done, value } = await r2.read();
      if (done) break;
      text += dec.decode(value);
    }
    expect(text).toContain("hey");
    await r2.cancel();
    expect(late).toBe(0);
  });
});

describe("resolveModel", () => {
  it("resolves a registered provider", () => {
    const model = textModel("x");
    registerModelProvider("mock", () => model);
    expect(resolveModel({ provider: "mock" as never, model: "m" })).toBe(model);
  });

  it("throws for unconfigured providers", () => {
    expect(() => resolveModel({ provider: "none", model: "m" })).toThrow(/not configured/);
  });
});
