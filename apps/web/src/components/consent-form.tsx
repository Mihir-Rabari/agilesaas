"use client";

import { useState } from "react";
import { Button } from "@agilesaas/ui";
import { authClient } from "@/lib/auth-client";

/** Host of the redirect target, or the whole value for schemes without a host. */
export function redirectTarget(uri: string): string {
  try {
    const url = new URL(uri);
    return url.host || uri;
  } catch {
    return uri;
  }
}

/**
 * Consent screen for the OAuth provider. The client name and logo are chosen by whoever registered
 * the client, so only the client id and the redirect host are shown, as plain text.
 */
export function ConsentForm({
  clientId,
  scopes,
  redirectUri,
}: {
  clientId: string;
  scopes: string[];
  redirectUri: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(accept: boolean) {
    setBusy(true);
    setError(null);
    const result = await authClient.oauth2.consent({ accept });
    setBusy(false);
    if (result.error) setError(result.error.message ?? "Something went wrong");
  }

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Client <code className="break-all">{clientId}</code> will send you back to{" "}
        <code className="break-all">{redirectTarget(redirectUri)}</code>.
      </p>
      {scopes.length > 0 && (
        <ul className="list-disc pl-5 text-sm">
          {scopes.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy} onClick={() => void decide(true)}>
          Allow
        </Button>
        <Button
          className="flex-1"
          variant="outline"
          disabled={busy}
          onClick={() => void decide(false)}
        >
          Deny
        </Button>
      </div>
    </div>
  );
}
