import type { ToolContext } from "@agilesaas/ai";
import { requireMcpAuth } from "@better-auth/mcp";

type Verified = Parameters<Parameters<typeof requireMcpAuth>[1]>[1];

/** Split a space-delimited OAuth scope claim. Empty entries are dropped so checks fail closed. */
export function parseScopes(scope: unknown): string[] {
  return typeof scope === "string" ? scope.split(" ").filter(Boolean) : [];
}

/**
 * Verifies the JWT access token (signature, issuer, audience, expiry and DPoP proof when bound)
 * against this instance's signing keys. Scopes are passed on in `extra.scopes` and enforced by
 * `ToolRegistry.execute` for tools that declare `requiredScope`.
 */
export function createAuthenticator(
  auth: Parameters<typeof requireMcpAuth>[0],
  resource: string,
): (req: Request) => Promise<ToolContext | null> {
  return async (req) => {
    let claims: Verified | undefined;
    const verify = requireMcpAuth(
      auth,
      (_req, verified) => {
        claims = verified;
        return new Response(null, { status: 204 });
      },
      { resource },
    );
    const res = await verify(req);
    if (!claims?.sub || res.status !== 204) return null;
    return {
      userId: claims.sub,
      extra: { clientId: claims.azp, scopes: parseScopes(claims.scope) },
    };
  };
}
