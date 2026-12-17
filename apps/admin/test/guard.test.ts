import { describe, expect, it } from "vitest";
import { parseAdminEnv } from "@/lib/env";
import { decideAccess } from "@/lib/guard";
import { ipAllowed } from "@/lib/ip";

const base = {
  ADMIN_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_SECRET: "w".repeat(32),
  ADMIN_EMAILS: "Boss@Example.com, ops@example.com",
};

describe("admin env", () => {
  it("uses its own secret and url, not the web app's", () => {
    const env = parseAdminEnv({ ...base, BETTER_AUTH_URL: "http://web.example" });
    expect(env.base.BETTER_AUTH_SECRET).toBe("a".repeat(32));
    expect(env.base.BETTER_AUTH_URL).toBe("http://localhost:3001");
    expect(env.policy.adminEmails).toEqual(["boss@example.com", "ops@example.com"]);
  });

  it("requires ADMIN_AUTH_SECRET", () => {
    expect(() => parseAdminEnv({ BETTER_AUTH_SECRET: "w".repeat(32) })).toThrow();
  });
});

describe("decideAccess", () => {
  const policy = (over = {}) => ({
    adminEmails: ["boss@example.com"],
    ipAllowlist: [],
    requireMfa: false,
    ...over,
  });

  it("allows allowlisted emails case-insensitively", () => {
    expect(decideAccess({ email: "BOSS@example.com" }, policy())).toBe("ok");
  });

  it("denies everyone when the allowlist is empty", () => {
    expect(decideAccess({ email: "boss@example.com" }, policy({ adminEmails: [] }))).toBe(
      "forbidden",
    );
  });

  it("denies non-admins", () => {
    expect(decideAccess({ email: "user@example.com" }, policy())).toBe("forbidden");
  });

  it("enforces MFA when required", () => {
    const p = policy({ requireMfa: true });
    expect(decideAccess({ email: "boss@example.com" }, p)).toBe("mfa_required");
    expect(decideAccess({ email: "boss@example.com", twoFactorEnabled: true }, p)).toBe("ok");
  });
});

describe("ipAllowed", () => {
  it("is disabled with an empty list", () => {
    expect(ipAllowed("1.2.3.4", [])).toBe(true);
    expect(ipAllowed(undefined, [])).toBe(true);
  });

  it("matches exact IPs and IPv4 CIDRs", () => {
    const list = ["203.0.113.5", "10.0.0.0/8", "192.168.1.0/24"];
    expect(ipAllowed("203.0.113.5", list)).toBe(true);
    expect(ipAllowed("10.200.3.4", list)).toBe(true);
    expect(ipAllowed("192.168.1.77", list)).toBe(true);
    expect(ipAllowed("192.168.2.1", list)).toBe(false);
    expect(ipAllowed("8.8.8.8", list)).toBe(false);
  });

  it("denies unknown or malformed addresses when a list is set", () => {
    expect(ipAllowed(undefined, ["10.0.0.0/8"])).toBe(false);
    expect(ipAllowed("999.1.1.1", ["10.0.0.0/8"])).toBe(false);
    expect(ipAllowed("10.0.0.1", ["10.0.0.0/99"])).toBe(false);
  });
});
