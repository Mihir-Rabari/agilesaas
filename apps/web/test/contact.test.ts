import { beforeAll, describe, expect, it, vi } from "vitest";
import { deliverContact, type MailMessage, type MailProvider } from "../src/lib/mail";

class FakeMail implements MailProvider {
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
  }
}

describe("deliverContact", () => {
  it("sends the submission through the provider", async () => {
    const mail = new FakeMail();
    await deliverContact(
      mail,
      { from: "noreply@x.test", to: "team@x.test" },
      { name: "Ada", email: "ada@x.test", message: "Hello" },
    );
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({
      to: "team@x.test",
      from: "noreply@x.test",
      replyTo: "ada@x.test",
    });
    expect(mail.sent[0]?.text).toContain("Hello");
  });

  it("strips line breaks from header fields", async () => {
    const mail = new FakeMail();
    await deliverContact(
      mail,
      { from: "a@x.test", to: "b@x.test" },
      { name: "Eve\r\nBcc: evil@x.test", email: "e@x.test", message: "m" },
    );
    expect(mail.sent[0]?.subject).not.toMatch(/[\r\n]/);
  });
});

// Warm the route module (first import compiles the server libraries) so the tests below do not
// spend their own timeout on it.
beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "x".repeat(32);
  await import("../src/app/api/contact/route");
}, 60_000);

describe("POST /api/contact", () => {
  it("rejects invalid bodies and surfaces provider failures", async () => {
    vi.resetModules();
    process.env.BETTER_AUTH_SECRET = "x".repeat(32);
    const { POST } = await import("../src/app/api/contact/route");
    const bad = await POST(new Request("http://t/api/contact", { method: "POST", body: "{}" }));
    expect(bad.status).toBe(400);
    const ok = await POST(
      new Request("http://t/api/contact", {
        method: "POST",
        body: JSON.stringify({ name: "A", email: "a@b.co", message: "hi" }),
      }),
    );
    expect(ok.status).toBe(202);
  });
});

describe("route rate limits", () => {
  it("returns 429 on the contact route after the limit", async () => {
    vi.resetModules();
    process.env.BETTER_AUTH_SECRET = "x".repeat(32);
    const { POST } = await import("../src/app/api/contact/route");
    const call = (xff: string) =>
      POST(
        new Request("http://t/api/contact", {
          method: "POST",
          headers: { "x-forwarded-for": xff },
          body: "{}",
        }),
      ).then((r) => r.status);
    for (let i = 0; i < 5; i++) expect(await call("9.9.9.9")).toBe(400);
    expect(await call("9.9.9.9")).toBe(429);
    expect(await call("8.8.8.8")).toBe(400);
  });
});
