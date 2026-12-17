import {
  IntegrationError,
  type ConnectResult,
  type Connection,
  type IntegrationProvider,
  type ToolExecutionResult,
} from "./types";

export interface ComposioOptions {
  apiKey: string;
  baseUrl?: string;
  /** Injectable for tests. */
  fetch?: typeof fetch;
}

/**
 * Composio REST client (v3.1 API). Uses fetch directly so it has no SDK dependency.
 *
 * Verified against the live API reference on 2026-12-17 (docs only, no live calls were made):
 * - Base URL and auth header (`x-api-key`): https://docs.composio.dev/reference.md
 * - Create connect link, `POST /connected_accounts/link`
 *   (body `auth_config_id`, `user_id`, `callback_url`; response `redirect_url`, `connected_account_id`):
 *   https://docs.composio.dev/reference/api-reference/connected-accounts/postConnectedAccountsLink.md
 *   The older `POST /connected_accounts` is deprecated for Composio-managed OAuth, see
 *   https://docs.composio.dev/reference/api-reference/connected-accounts/postConnectedAccounts.md
 * - List, `GET /connected_accounts?user_ids=` (response `items[].id|status|toolkit.slug`):
 *   https://docs.composio.dev/reference/api-reference/connected-accounts/getConnectedAccounts.md
 * - Execute, `POST /tools/execute/{tool_slug}` (body `user_id`, `arguments`,
 *   `connected_account_id`; response `successful`, `data`, `error`):
 *   https://docs.composio.dev/reference/api-reference/tools/postToolsExecuteByToolSlug.md
 * Still unverified against a live account: real responses, error bodies and rate limits.
 */
export class ComposioProvider implements IntegrationProvider {
  private baseUrl: string;
  private fetchImpl: typeof fetch;

  constructor(private opts: ComposioOptions) {
    if (!opts.apiKey) throw new IntegrationError("COMPOSIO_API_KEY is required");
    this.baseUrl = (opts.baseUrl ?? "https://backend.composio.dev/api/v3.1").replace(/\/$/, "");
    this.fetchImpl = opts.fetch ?? fetch;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        "x-api-key": this.opts.apiKey,
        ...init.headers,
      },
    });
    if (!res.ok) {
      throw new IntegrationError(`Composio request failed (${res.status}) for ${path}`, res.status);
    }
    return (await res.json()) as T;
  }

  async connect(
    userId: string,
    authConfigId: string,
    callbackUrl?: string,
  ): Promise<ConnectResult> {
    const r = await this.request<{ redirect_url?: string; connected_account_id?: string }>(
      "/connected_accounts/link",
      {
        method: "POST",
        body: JSON.stringify({
          auth_config_id: authConfigId,
          user_id: userId,
          ...(callbackUrl ? { callback_url: callbackUrl } : {}),
        }),
      },
    );
    const redirectUrl = r.redirect_url;
    if (!redirectUrl) throw new IntegrationError("Composio did not return a redirect URL");
    return { redirectUrl, connectionId: r.connected_account_id };
  }

  async listConnections(userId: string): Promise<Connection[]> {
    const r = await this.request<{
      items?: { id: string; status: string; toolkit?: { slug?: string } }[];
    }>(`/connected_accounts?user_ids=${encodeURIComponent(userId)}`);
    return (r.items ?? []).map((i) => ({
      id: i.id,
      app: i.toolkit?.slug ?? "unknown",
      status: i.status,
    }));
  }

  async executeTool(
    userId: string,
    toolSlug: string,
    args: Record<string, unknown>,
    connectionId?: string,
  ): Promise<ToolExecutionResult> {
    const r = await this.request<{ successful?: boolean; data?: unknown; error?: string | null }>(
      `/tools/execute/${encodeURIComponent(toolSlug)}`,
      {
        method: "POST",
        body: JSON.stringify({
          user_id: userId,
          arguments: args,
          ...(connectionId ? { connected_account_id: connectionId } : {}),
        }),
      },
    );
    return { successful: r.successful ?? false, data: r.data, error: r.error ?? undefined };
  }
}
