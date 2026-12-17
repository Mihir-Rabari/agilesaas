export interface Connection {
  id: string;
  app: string;
  status: string;
}

export interface ConnectResult {
  /** Send the user here to authorize the app. */
  redirectUrl: string;
  connectionId?: string;
}

export interface ToolExecutionResult {
  successful: boolean;
  data: unknown;
  error?: string;
}

/** Third-party app integrations. Composio is the default; implement this to swap vendors. */
export interface IntegrationProvider {
  connect(userId: string, authConfigId: string, callbackUrl?: string): Promise<ConnectResult>;
  listConnections(userId: string): Promise<Connection[]>;
  executeTool(
    userId: string,
    toolSlug: string,
    args: Record<string, unknown>,
    connectionId?: string,
  ): Promise<ToolExecutionResult>;
}

export class IntegrationError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "IntegrationError";
  }
}
