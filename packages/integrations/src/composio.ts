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
 * Composio REST client (v3 API). Uses fetch directly so it has no SDK dependency.
 * Endpoint paths follow Composio's public v3 docs. Verify against the current API
 * reference before relying on it in production.
 */
export class ComposioProvider implements IntegrationProvider {
  private baseUrl: string;
  private fetchImpl: typeof fetch;

  constructor(private opts: ComposioOptions) {
    if (!opts.apiKey) throw new IntegrationError("COMPOSIO_API_KEY is required");
    this.baseUrl = (opts.baseUrl ?? "https://backend.composio.dev/api/v3").replace(/\/$/, "");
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
    const r = await this.request<{ id?: string; redirect_url?: string; redirect_uri?: string }>(
      "/connected_accounts",
      {
        method: "POST",
        body: JSON.stringify({
          auth_config: { id: authConfigId },
          connection: { user_id: userId, ...(callbackUrl ? { callback_url: callbackUrl } : {}) },
        }),
      },
    );
    const redirectUrl = r.redirect_url ?? r.redirect_uri;
    if (!redirectUrl) throw new IntegrationError("Composio did not return a redirect URL");
    return { redirectUrl, connectionId: r.id };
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
