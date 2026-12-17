import { describe, expect, it } from "vitest";
import { EnvValidationError, featureFlags, parseEnv } from "../src";

const base = { BETTER_AUTH_SECRET: "x".repeat(32) };

describe("parseEnv", () => {
  it("applies defaults", () => {
    const env = parseEnv(base);
    expect(env.NODE_ENV).toBe("development");
    expect(env.MCP_PORT).toBe(3100);
    expect(env.FEATURE_MFA).toBe(false);
  });

  it("rejects a short auth secret", () => {
    expect(() => parseEnv({ BETTER_AUTH_SECRET: "short" })).toThrow(EnvValidationError);
  });

  it("parses booleans and flags", () => {
    const env = parseEnv({ ...base, FEATURE_MFA: "true", FEATURE_AI: "1" });
    const flags = featureFlags(env);
    expect(flags.mfa).toBe(true);
    expect(flags.ai).toBe(true);
    expect(flags.passkey).toBe(false);
  });

  it("requires razorpay keys when payments enabled", () => {
    expect(() => parseEnv({ ...base, FEATURE_PAYMENTS: "true" })).toThrow(/RAZORPAY_KEY_ID/);
    expect(
      parseEnv({
        ...base,
        FEATURE_PAYMENTS: "true",
        RAZORPAY_KEY_ID: "k",
        RAZORPAY_KEY_SECRET: "s",
      }).FEATURE_PAYMENTS,
    ).toBe(true);
  });

  it("requires REDIS_URL for redis rate limit store", () => {
    expect(() => parseEnv({ ...base, RATE_LIMIT_STORE: "redis" })).toThrow(/REDIS_URL/);
  });

  it("treats empty optional strings as undefined", () => {
    expect(parseEnv({ ...base, GOOGLE_CLIENT_ID: "" }).GOOGLE_CLIENT_ID).toBeUndefined();
  });
});
