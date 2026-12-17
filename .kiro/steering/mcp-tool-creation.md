---
inclusion: auto
name: mcp-tool-creation
description: Use when adding a tool that both the in-app AI agent and the MCP server can call. Explains the shared ToolRegistry, schemas, auth context and tests.
---

# MCP tool creation

One registry serves two surfaces. A tool defined with `defineTool` in `packages/ai/src/tools.ts` is available to the Vercel AI SDK agent (`registry.toAiTools(ctx)`) and to the MCP server (`apps/mcp-server/src/mcp.ts`).

## Define a tool

```ts
import { z } from "zod";
import { defineTool, type ToolRegistry } from "@agilesaas/ai";

export function registerContactTools(registry: ToolRegistry, crm: CrmService) {
  registry.register(
    defineTool({
      name: "crm_find_contact",
      description: "Find a CRM contact by email. Returns null when none matches.",
      schema: z.object({ email: z.string().email() }),
      execute: async ({ email }, ctx) => crm.findContactByEmail(ctx.orgId!, email),
    }),
  );
}
```

## Rules

- `schema` must be `z.object` (MCP needs an object shape). Describe fields with `.describe()`.
- Names are `snake_case`, unique, and start with the domain (`crm_`, `erp_`).
- `description` tells the model when to use the tool and what it returns.
- Never trust the model. Authorize with `ctx.userId` and `ctx.orgId`, which come from the OAuth session on MCP and from the session in the web chat route. Do not take them from tool input.
- Return small JSON. Do not return secrets or whole tables.
- Writes should be idempotent or clearly named (`crm_create_contact`).
- Duplicate names throw at registration. Register in one place.

## Wire up

Register your function where the registry is built for the app (`apps/mcp-server/src/main.ts` and the chat route in `apps/web`). Keep `registerExampleTools` for demos only.

## Test

Add a vitest case that calls `registry.execute(name, input, ctx)` with valid input, invalid input (expects a ZodError) and a context with the wrong org. For the MCP surface, see `apps/mcp-server/test`.
