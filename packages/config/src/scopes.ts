/**
 * OAuth scope scheme for MCP tools: `tools:<verb>`.
 * - `tools:read` for tools that only read data.
 * - `tools:write` for tools that change data or have side effects.
 * Products may add narrower scopes of the same shape (for example `tools:invoices`) and list
 * them in `AuthConfig.mcp.scopes` so clients can request them.
 */
export const TOOL_SCOPES = {
  read: "tools:read",
  write: "tools:write",
} as const;

export type ToolScope = (typeof TOOL_SCOPES)[keyof typeof TOOL_SCOPES];

/** Identity scopes plus tool scopes. The OAuth provider only grants scopes it lists. */
export const DEFAULT_MCP_SCOPES: readonly string[] = [
  "openid",
  "profile",
  "email",
  "offline_access",
  TOOL_SCOPES.read,
  TOOL_SCOPES.write,
];
