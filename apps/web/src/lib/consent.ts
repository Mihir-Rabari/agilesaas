import { oauthClient, type AnyDatabase } from "@agilesaas/db";
import { eq } from "drizzle-orm";

export interface ConsentQuery {
  client_id?: string;
  scope?: string;
  redirect_uri?: string;
}

export type ConsentRequest =
  | { ok: true; clientId: string; name: string; redirectUris: string[]; scopes: string[] }
  | { ok: false; reason: string };

/**
 * Resolves the pending authorization request against the stored client record (registered or
 * CIMD) instead of trusting the query string. The query is only used to pick the record and to
 * check that the link matches it: the redirect URI must be one the client registered, and the
 * requested scopes must fit the client's stored scopes when it has any. The name shown is the
 * stored one.
 */
export async function resolveConsentRequest(
  db: AnyDatabase,
  query: ConsentQuery,
): Promise<ConsentRequest> {
  const clientId = query.client_id?.trim();
  if (!clientId) return { ok: false, reason: "The request has no client." };
  const [client] = await db
    .select({
      clientId: oauthClient.clientId,
      name: oauthClient.name,
      redirectUris: oauthClient.redirectUris,
      scopes: oauthClient.scopes,
      disabled: oauthClient.disabled,
    })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId))
    .limit(1);
  if (!client || client.disabled) return { ok: false, reason: "This client is not registered." };
  const redirectUri = query.redirect_uri?.trim();
  if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
    return { ok: false, reason: "The redirect address does not match the client." };
  }
  const requested = (query.scope ?? "").split(" ").filter(Boolean);
  const allowed = client.scopes ?? [];
  if (allowed.length > 0 && requested.some((s) => !allowed.includes(s))) {
    return { ok: false, reason: "The requested access does not match the client." };
  }
  return {
    ok: true,
    clientId: client.clientId,
    name: client.name?.trim() || client.clientId,
    redirectUris: client.redirectUris,
    scopes: requested,
  };
}
