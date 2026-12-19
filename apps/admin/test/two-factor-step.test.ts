import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TwoFactorStep, verifyCode, type TwoFactorClient } from "../src/components/two-factor-step";

function fakeClient(result: { error: { message?: string } | null } = { error: null }) {
  const verifyTotp = vi.fn(async () => result);
  const verifyBackupCode = vi.fn(async () => result);
  const client: TwoFactorClient = { twoFactor: { verifyTotp, verifyBackupCode } };
  return { client, verifyTotp, verifyBackupCode };
}

describe("verifyCode", () => {
  it("sends a trimmed authenticator code to verifyTotp only", async () => {
    const f = fakeClient();
    expect(await verifyCode(f.client, "totp", " 123456 ")).toBeNull();
    expect(f.verifyTotp).toHaveBeenCalledWith({ code: "123456" });
    expect(f.verifyBackupCode).not.toHaveBeenCalled();
  });

  it("sends a trimmed backup code to verifyBackupCode only", async () => {
    const f = fakeClient();
    expect(await verifyCode(f.client, "backup", "  abcde-12345\n")).toBeNull();
    expect(f.verifyBackupCode).toHaveBeenCalledWith({ code: "abcde-12345" });
    expect(f.verifyTotp).not.toHaveBeenCalled();
  });

  it("returns the server message when a code is rejected", async () => {
    const f = fakeClient({ error: { message: "Invalid backup code" } });
    expect(await verifyCode(f.client, "backup", "nope")).toBe("Invalid backup code");
  });

  it("falls back to a default message per kind", async () => {
    const f = fakeClient({ error: {} });
    expect(await verifyCode(f.client, "totp", "000000")).toBe("Invalid code");
    expect(await verifyCode(f.client, "backup", "nope")).toBe("Invalid backup code");
  });

  it("rejects a blank code without calling the server", async () => {
    const f = fakeClient();
    expect(await verifyCode(f.client, "backup", "   ")).toBe("Enter a code");
    expect(f.verifyBackupCode).not.toHaveBeenCalled();
  });
});

describe("TwoFactorStep", () => {
  const props = { error: null, onSubmit: () => {}, onSwitch: () => {} };

  it("shows the authenticator input and links to the backup code step", () => {
    const html = renderToStaticMarkup(createElement(TwoFactorStep, { ...props, kind: "totp" }));
    expect(html).toContain("Authenticator code");
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain("Use a backup code instead");
  });

  it("shows the backup code input and links back to the authenticator step", () => {
    const html = renderToStaticMarkup(createElement(TwoFactorStep, { ...props, kind: "backup" }));
    expect(html).toContain("Backup code");
    expect(html).not.toContain('inputMode="numeric"');
    expect(html).toContain("Use an authenticator code instead");
    expect(html).toContain("works once");
  });

  it("renders an error as an alert", () => {
    const html = renderToStaticMarkup(
      createElement(TwoFactorStep, { ...props, kind: "backup", error: "Invalid backup code" }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Invalid backup code");
  });
});
