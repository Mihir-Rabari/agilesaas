"use client";

import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useState, type FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";

const authClient = createAuthClient({ plugins: [twoFactorClient()] });

type Step = "start" | "verify" | "done";

export function MfaEnroll({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(enabled ? "done" : "start");
  const [error, setError] = useState<string | null>(null);
  const [totpURI, setTotpURI] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);

  async function onEnable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const password = String(new FormData(e.currentTarget).get("password"));
    const { data, error } = await authClient.twoFactor.enable({ password, method: "totp" });
    if (error || !data || data.method !== "totp") {
      return setError(error?.message ?? "Could not start setup");
    }
    setTotpURI(data.totpURI);
    setBackupCodes(data.backupCodes);
    setStep("verify");
  }

  async function onVerify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    const { error } = await authClient.twoFactor.verifyTotp({ code });
    if (error) return setError(error.message ?? "Invalid code");
    setStep("done");
    router.refresh();
  }

  const errorEl = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );

  if (step === "start") {
    return (
      <form onSubmit={onEnable} className="space-y-4">
        <p className="text-muted-foreground">
          Confirm your password to generate an authenticator secret.
        </p>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
        </div>
        {errorEl}
        <Button type="submit">Start setup</Button>
      </form>
    );
  }

  if (step === "verify") {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">
          Scan this QR code with an authenticator app, then enter the 6 digit code.
        </p>
        <div className="inline-block bg-white p-3">
          <QRCodeSVG value={totpURI} size={176} title="Authenticator QR code" />
        </div>
        <div>
          <p className="text-sm font-medium">Backup codes (store them somewhere safe)</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm">
            {backupCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
        <form onSubmit={onVerify} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Authenticator code</Label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              required
              autoComplete="one-time-code"
            />
          </div>
          {errorEl}
          <Button type="submit">Verify and enable</Button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p>Two-factor authentication is enabled on your account.</p>
      <Button onClick={() => router.push("/")}>Continue to console</Button>
    </div>
  );
}
