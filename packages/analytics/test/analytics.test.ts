import { describe, expect, it } from "vitest";
import { createServerAnalytics, initClientAnalytics } from "../src";

describe("analytics", () => {
  it("server returns a safe no-op without a key", async () => {
    const a = createServerAnalytics({});
    expect(() => a.capture("u", "e")).not.toThrow();
    await expect(a.shutdown()).resolves.toBeUndefined();
  });
  it("client is a no-op outside the browser", () => {
    expect(initClientAnalytics({ key: "phc_x" })).toBeUndefined();
  });
});
