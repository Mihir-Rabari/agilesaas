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
 * Consent screen for the OAuth provider. The page passes values read from the stored client
 * record, not the query string. The name is chosen by whoever registered the client, so it is
 * shown as plain text next to the client id and the redirect host.
 */
export function ConsentForm({
  clientId,
  clientName,
  scopes,
  redirectUri,
}: {
  clientId: string;
  clientName: string;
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
        <strong className="break-all">{clientName}</strong> (client{" "}
        <code className="break-all">{clientId}</code>) will send you back to{" "}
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
