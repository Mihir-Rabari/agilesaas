import type { Env } from "@agilesaas/config";
import { describe, expect, it } from "vitest";
import { emailAuthOptions } from "../src/lib/auth-options";
import type { MailMessage, MailProvider } from "../src/lib/mail";

const sent: MailMessage[] = [];
const provider: MailProvider = { send: async (m) => void sent.push(m) };
const env = (over: Partial<Env>) =>
  ({ NODE_ENV: "test", MAIL_PROVIDER: "console", ...over }) as Env;

describe("emailAuthOptions", () => {
  it("requires verification with a real mail provider", () => {
    const o = emailAuthOptions(env({ MAIL_PROVIDER: "smtp", NODE_ENV: "production" }), provider);
    expect(o.emailPassword).toEqual({ enabled: true, requireEmailVerification: true });
  });

  it("leaves verification optional with the console provider outside production", () => {
    const o = emailAuthOptions(env({}), provider);
    expect(o.emailPassword.requireEmailVerification).toBe(false);
  });

  it("refuses the console provider in production", () => {
    expect(() => emailAuthOptions(env({ NODE_ENV: "production" }), provider)).toThrow(
      /MAIL_PROVIDER must be smtp or ses/,
    );
  });

  it("attaches a sender that mails the verification link", async () => {
    const o = emailAuthOptions(env({ MAIL_FROM: "a@x.test" }), provider);
    await o.sendVerificationEmail({
      user: { email: "u@x.test", name: "U" },
      url: "http://x/verify?token=t",
    });
    expect(sent[0]).toMatchObject({ to: "u@x.test", from: "a@x.test" });
    expect(sent[0]!.text).toContain("token=t");
  });
});
