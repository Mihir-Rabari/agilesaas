"use client";

import { useState, type FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";

export function ConnectForm() {
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const authConfigId = String(new FormData(e.currentTarget).get("authConfigId"));
    const res = await fetch("/api/connections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ authConfigId }),
    });
    if (!res.ok) return setError("Could not start the connection.");
    const { redirectUrl } = (await res.json()) as { redirectUrl: string };
    // Only follow https redirects supplied by the provider.
    if (redirectUrl.startsWith("https://")) window.location.href = redirectUrl;
    else setError("Unexpected redirect from provider.");
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-md items-end gap-2">
      <div className="flex-1 space-y-2">
        <Label htmlFor="authConfigId">Auth config ID</Label>
        <Input id="authConfigId" name="authConfigId" required placeholder="ac_..." />
      </div>
      <Button type="submit">Connect</Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
