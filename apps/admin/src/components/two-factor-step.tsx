import type { FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";

export type CodeKind = "totp" | "backup";

/** The part of the better-auth client the second sign-in step calls. */
export interface TwoFactorClient {
  twoFactor: {
    verifyTotp(input: { code: string }): Promise<{ error: { message?: string } | null }>;
    verifyBackupCode(input: { code: string }): Promise<{ error: { message?: string } | null }>;
  };
}

/** Verifies one code. Returns an error message, or null when the code was accepted. */
export async function verifyCode(
  client: TwoFactorClient,
  kind: CodeKind,
  raw: string,
): Promise<string | null> {
  const code = raw.trim();
  if (!code) return "Enter a code";
  const { error } =
    kind === "totp"
      ? await client.twoFactor.verifyTotp({ code })
      : await client.twoFactor.verifyBackupCode({ code });
  if (!error) return null;
  return error.message ?? (kind === "totp" ? "Invalid code" : "Invalid backup code");
}

/** Second sign-in step: an authenticator code, or a one-time backup code. */
export function TwoFactorStep({
  kind,
  error,
  busy = false,
  onSubmit,
  onSwitch,
}: {
  kind: CodeKind;
  error: string | null;
  busy?: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onSwitch: () => void;
}) {
  const totp = kind === "totp";
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="code">{totp ? "Authenticator code" : "Backup code"}</Label>
        <Input
          id="code"
          name="code"
          required
          autoComplete="one-time-code"
          {...(totp ? { inputMode: "numeric" as const } : { spellCheck: false })}
        />
        {!totp && (
          <p className="text-xs text-muted-foreground">
            Each backup code works once. Enter one you saved when you set up two-factor.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        Verify
      </Button>
      <button type="button" onClick={onSwitch} className="text-sm underline">
        {totp ? "Use a backup code instead" : "Use an authenticator code instead"}
      </button>
    </form>
  );
}
