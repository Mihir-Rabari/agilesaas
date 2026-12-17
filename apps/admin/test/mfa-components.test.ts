import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("better-auth/react", () => ({
  createAuthClient: () => ({ twoFactor: {}, signIn: {} }),
}));
vi.mock("better-auth/client/plugins", () => ({ twoFactorClient: () => ({}) }));

describe("MfaEnroll", () => {
  it("asks for the password first when MFA is not enabled", async () => {
    const { MfaEnroll } = await import("../src/components/mfa-enroll");
    const html = renderToStaticMarkup(createElement(MfaEnroll, { enabled: false }));
    expect(html).toContain("Confirm your password");
    expect(html).toContain('type="password"');
    expect(html).toContain("Start setup");
  });

  it("shows the done state when MFA is already enabled", async () => {
    const { MfaEnroll } = await import("../src/components/mfa-enroll");
    const html = renderToStaticMarkup(createElement(MfaEnroll, { enabled: true }));
    expect(html).toContain("Two-factor authentication is enabled");
    expect(html).not.toContain('type="password"');
  });
});

describe("SignInForm", () => {
  it("starts with email and password, not the code step", async () => {
    const { SignInForm } = await import("../src/components/sign-in-form");
    const html = renderToStaticMarkup(createElement(SignInForm));
    expect(html).toContain('type="email"');
    expect(html).toContain('type="password"');
    expect(html).not.toContain("Authenticator code");
  });
});
