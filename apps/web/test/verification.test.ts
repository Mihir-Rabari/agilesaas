import { createAuth, defineAuthConfig } from "@agilesaas/auth";
import { createTestDb } from "@agilesaas/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verificationSender, type MailMessage, type MailProvider } from "../src/lib/mail";

class FakeMail implements MailProvider {
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
  }
}

const mail = new FakeMail();
let t: Awaited<ReturnType<typeof createTestDb>>;
let auth: ReturnType<typeof createAuth>;
beforeAll(async () => {
  t = await createTestDb();
  auth = createAuth(
    defineAuthConfig(
      { secret: "x".repeat(32), baseURL: "http://localhost:3000" },
      {
        emailPassword: { enabled: true, requireEmailVerification: true },
        sendVerificationEmail: verificationSender(mail, "noreply@x.test"),
      },
    ),
    t.db as never,
  );
  await auth.$context;
}, 60_000);
afterAll(async () => {
  await t?.close();
});

describe("web sign-up verification", () => {
  it("sends the verification link through the MailProvider", async () => {
    await auth.api.signUpEmail({
      body: { name: "Ada\r\nBcc: x", email: "ada@x.test", password: "correct horse battery" },
    });
    expect(mail.sent).toHaveLength(1);
    const m = mail.sent[0]!;
    expect(m).toMatchObject({ to: "ada@x.test", from: "noreply@x.test" });
    expect(m.subject).toBe("Verify your email");
    expect(m.text).toMatch(/http:\/\/localhost:3000\/api\/auth\/verify-email\?token=/);
    expect(m.text.split("\n")[0]).not.toMatch(/[\r]/);
  });
});
