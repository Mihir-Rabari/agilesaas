import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";

const req = (path: string, init: ConstructorParameters<typeof NextRequest>[1] = {}) =>
  new NextRequest(`http://localhost:3000${path}`, init);

afterEach(() => vi.unstubAllEnvs());

describe("web middleware", () => {
  it("adds security headers and a request id", async () => {
    const res = await middleware(req("/"));
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("allows Razorpay checkout in CSP", async () => {
    const csp = (await middleware(req("/"))).headers.get("content-security-policy");
    expect(csp).toContain("https://checkout.razorpay.com");
  });

  describe("production script-src", () => {
    const scriptSrc = (res: Response) =>
      res.headers
        .get("content-security-policy")
        ?.split("; ")
        .find((d) => d.startsWith("script-src"));

    it("gives dynamic routes a per-request nonce and no 'unsafe-inline'", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const a = scriptSrc(await middleware(req("/sign-in")));
      const b = scriptSrc(await middleware(req("/sign-in")));
      expect(a).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/=]+' https:\/\/checkout/);
      expect(a).not.toContain("'unsafe-inline'");
      expect(a).not.toBe(b);
    });

    it("leaves prerendered routes to the build-time hash policy", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const res = await middleware(req("/pricing"));
      expect(res.headers.get("content-security-policy")).toBeNull();
      expect(res.headers.get("x-frame-options")).toBe("DENY");
    });
  });

  it("redirects anonymous dashboard requests to sign-in", async () => {
    const res = await middleware(req("/dashboard/chat"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/sign-in?next=%2Fdashboard%2Fchat",
    );
  });

  it("lets requests with a session cookie through", async () => {
    const res = await middleware(
      req("/dashboard", { headers: { cookie: "better-auth.session_token=abc" } }),
    );
    expect(res.status).toBe(200);
  });

  it("rate limits API calls per IP", async () => {
    const ip = { "x-forwarded-for": "203.0.113.9" };
    let last = 200;
    for (let i = 0; i < 125; i++) {
      last = (await middleware(req("/api/contact", { headers: ip }))).status;
    }
    expect(last).toBe(429);
  });

  it("does not let a spoofed left-most X-Forwarded-For dodge the limit", async () => {
    let last = 200;
    for (let i = 0; i < 125; i++) {
      const headers = { "x-forwarded-for": `10.9.${i}.1, 203.0.113.77` };
      last = (await middleware(req("/api/contact", { headers }))).status;
    }
    expect(last).toBe(429);
  });
});

describe("web middleware rate limit without X-Forwarded-For", () => {
  it("fails closed: varying User-Agent does not mint new buckets", async () => {
    const call = (ua: string) =>
      middleware(req("/api/other", { headers: { "user-agent": ua } })).then((r) => r.status);
    for (let i = 0; i < 120; i++) await call(`rotating-${i}`);
    expect(await call("brand-new-client")).toBe(429);
  });

  it("still separates clients that have a forwarded address", async () => {
    const call = (ip: string) =>
      middleware(req("/api/other", { headers: { "x-forwarded-for": ip } })).then((r) => r.status);
    for (let i = 0; i < 121; i++) await call("203.0.113.9");
    expect(await call("203.0.113.9")).toBe(429);
    expect(await call("203.0.113.10")).not.toBe(429);
  });
});

describe("web middleware webhook path", () => {
  it("keeps the Razorpay webhook out of the shared API rate limit", async () => {
    const headers = { "x-forwarded-for": "198.51.100.5" };
    for (let i = 0; i < 125; i++) await middleware(req("/api/other", { headers }));
    expect((await middleware(req("/api/other", { headers }))).status).toBe(429);
    expect((await middleware(req("/api/payments/webhook", { headers }))).status).toBe(200);
  });
});
