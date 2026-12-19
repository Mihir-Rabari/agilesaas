import { chatUsage, user } from "@agilesaas/db";
import { createTestDb } from "@agilesaas/db/testing";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let t: Awaited<ReturnType<typeof createTestDb>>;
let model: MockLanguageModelV4;
let userId = "";

vi.mock("@agilesaas/config", async (orig) => ({
  ...(await orig<typeof import("@agilesaas/config")>()),
  getEnv: () => ({ AI_PROVIDER: "mock", AI_MODEL: "m" }),
  featureFlags: () => ({ ai: true }),
}));
vi.mock("@agilesaas/ai", async (orig) => ({
  ...(await orig<typeof import("@agilesaas/ai")>()),
  resolveModel: () => model,
}));
vi.mock("@/lib/server", () => ({
  getDb: () => ({ db: t.db }),
  getSession: async () => ({ user: { id: userId, name: userId }, session: {} }),
  rateLimit: async () => null,
}));

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
const goodChunks = [
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", delta: "hey" },
  { type: "text-end", id: "t" },
  { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
];
const modelWith = (chunks: unknown[]) =>
  new MockLanguageModelV4({
    doStream: async () => ({ stream: simulateReadableStream({ chunks: chunks as never[] }) }),
  });

const chatBody = { messages: [{ role: "user", parts: [{ type: "text", text: "hi" }] }] };
const post = async (body: unknown = chatBody) => {
  // The route caches its handler, and with it the model, so load a fresh copy per request.
  vi.resetModules();
  const { POST } = await import("../src/app/api/chat/route");
  return POST(new Request("http://t/api/chat", { method: "POST", body: JSON.stringify(body) }));
};
const used = async (day: string) =>
  (
    await t.db
      .select()
      .from(chatUsage)
      .where(and(eq(chatUsage.userId, userId), eq(chatUsage.day, day)))
  )[0]?.count ?? 0;
const today = () => new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  t = await createTestDb();
}, 60_000);
afterAll(() => t.close());
beforeEach(async () => {
  userId = `u${crypto.randomUUID()}`;
  await t.db.insert(user).values({ id: userId, name: userId, email: `${userId}@example.com` });
});
afterEach(() => vi.useRealTimers());

describe("POST /api/chat quota refund", () => {
  it("keeps the message counted after a good answer", async () => {
    model = modelWith(goodChunks);
    const res = await post();
    expect(await res.text()).toContain("hey");
    expect(await used(today())).toBe(1);
  });

  it("refunds a bad request body", async () => {
    model = modelWith(goodChunks);
    expect((await post({ nope: 1 })).status).toBe(400);
    expect(await used(today())).toBe(0);
  });

  it("refunds when the model fails after the stream started", async () => {
    model = modelWith([
      { type: "text-start", id: "t" },
      { type: "error", error: new Error("boom") },
    ]);
    const res = await post();
    expect(res.status).toBe(200);
    await res.text();
    expect(await used(today())).toBe(0);
  });

  it("keeps the count when the client leaves before any text arrives", async () => {
    model = new MockLanguageModelV4({
      doStream: async () => ({ stream: new ReadableStream({ start() {} }) }),
    });
    const res = await post();
    const reader = res.body!.getReader();
    const pending = reader.read().catch(() => {});
    await reader.cancel();
    await pending;
    expect(await used(today())).toBe(1);
  });

  it("refunds the day the message was counted when the stream fails after UTC midnight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2031-05-01T23:59:59.000Z"));
    model = modelWith([
      { type: "text-start", id: "t" },
      { type: "error", error: new Error("boom") },
    ]);
    const res = await post();
    // The stream is read after the clock has crossed into the next day.
    vi.setSystemTime(new Date("2031-05-02T00:00:02.000Z"));
    // Count a message on the new day so a wrong refund would show up there.
    const { consumeChatQuota } = await import("@agilesaas/db");
    await consumeChatQuota(t.db, userId);
    await res.text();
    expect(await used("2031-05-01")).toBe(0);
    expect(await used("2031-05-02")).toBe(1);
  });
});
