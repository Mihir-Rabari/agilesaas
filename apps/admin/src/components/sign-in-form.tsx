"use client";

import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";
import { TwoFactorStep, verifyCode, type CodeKind } from "./two-factor-step";

const authClient = createAuthClient({ plugins: [twoFactorClient()] });

export function SignInForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [kind, setKind] = useState<CodeKind>("totp");
  const [busy, setBusy] = useState(false);

  async function onVerify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const message = await verifyCode(
      authClient,
      kind,
      String(new FormData(e.currentTarget).get("code")),
    );
    setBusy(false);
    if (message) return setError(message);
    router.push("/");
    router.refresh();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const { data, error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (error) return setError(error.message ?? "Sign in failed");
    if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      return setNeedsCode(true);
    }
    router.push("/");
    router.refresh();
  }

  if (needsCode) {
    return (
      <TwoFactorStep
        kind={kind}
        error={error}
        busy={busy}
        onSubmit={onVerify}
        onSwitch={() => {
          setError(null);
          setKind(kind === "totp" ? "backup" : "totp");
        }}
      />
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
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
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full">
        Sign in
      </Button>
    </form>
  );
}
