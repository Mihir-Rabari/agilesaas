import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";

const req = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost:3001${path}`, { headers });

afterEach(() => {
  vi.unstubAllEnvs();
  delete process.env.ADMIN_IP_ALLOWLIST;
});

describe("admin middleware", () => {
  it("redirects anonymous requests to sign-in", () => {
    const res = middleware(req("/users"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-in");
  });

  it("serves sign-in without a session and sets hardened headers", () => {
    const res = middleware(req("/sign-in"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  it("uses a nonce and no 'unsafe-inline' in script-src in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = middleware(req("/sign-in"));
    const scriptSrc = res.headers
      .get("content-security-policy")!
      .split("; ")
      .find((d) => d.startsWith("script-src"))!;
    expect(scriptSrc).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/=]+'$/);
  });

  it("passes requests that carry an admin session cookie", () => {
    const res = middleware(req("/users", { cookie: "agilesaas-admin.session_token=x" }));
    expect(res.status).toBe(200);
  });

  it("ignores the web app's session cookie", () => {
    const res = middleware(req("/users", { cookie: "better-auth.session_token=x" }));
    expect(res.status).toBe(307);
  });

  it("blocks IPs outside the allowlist with 403", () => {
    process.env.ADMIN_IP_ALLOWLIST = "203.0.113.0/24";
    expect(middleware(req("/sign-in", { "x-forwarded-for": "198.51.100.1" })).status).toBe(403);
    expect(middleware(req("/sign-in", { "x-forwarded-for": "203.0.113.10" })).status).toBe(200);
    // A spoofed allowlisted value in front of the real peer must not pass.
    expect(
      middleware(req("/sign-in", { "x-forwarded-for": "203.0.113.10, 198.51.100.1" })).status,
    ).toBe(403);
    expect(middleware(req("/sign-in")).status).toBe(403);
  });
});
