import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolContext, ToolRegistry } from "@agilesaas/ai";
import { z } from "zod";

/** Build an MCP server exposing every tool in the shared registry. One instance per request (stateless). */
export function buildMcpServer(
  registry: ToolRegistry,
  ctx: ToolContext,
  name = "agilesaas",
): McpServer {
  registry.assertAllScoped();
  const server = new McpServer({ name, version: "0.0.0" });
  for (const def of registry.list()) {
    const shape = def.schema instanceof z.ZodObject ? def.schema.shape : {};
    server.registerTool(
      def.name,
      { description: def.description, inputSchema: shape },
      async (args: unknown) => {
        try {
          const result = await registry.execute(def.name, args, ctx);
          return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
        } catch (e) {
          const message = e instanceof Error ? e.message : "Tool failed";
          return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
      },
    );
  }
  return server;
}
