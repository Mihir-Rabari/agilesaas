---
inclusion: auto
name: composio-integration
description: Use when connecting third-party apps (Gmail, Slack, GitHub, etc.) through Composio or swapping the integration vendor. Covers the IntegrationProvider interface, connect flow, tool execution and the unverified live API status.
---

# Composio integration

Code: `packages/integrations/src` (`types.ts` interface, `composio.ts` REST client, `factory.ts` env-driven selection). UI: `apps/web/src/app/dashboard` connections page, API: `apps/web/src/app/api/connections`.

## Interface

`IntegrationProvider` has `connect(userId, authConfigId, callbackUrl?)`, `listConnections(userId)` and `executeTool(userId, toolSlug, args, connectionId?)`. Callers use the interface only. The factory returns Composio when `COMPOSIO_API_KEY` is set, otherwise a disabled provider.

## Add an integration for users

1. Create an auth config for the app in the Composio dashboard and note its ID.
2. Call `connect(user.id, authConfigId, callbackUrl)` from a server route and send the user to `redirectUrl`.
3. List `listConnections(user.id)` to show status. Treat only connections whose status is active as usable.
4. Run actions with `executeTool(user.id, "GMAIL_SEND_EMAIL", args)`. Check `successful` and surface `error`.

## Expose to the agent

Wrap a Composio action as a registry tool (see `mcp-tool-creation`) and take the user ID from the tool context.

## Status and cautions

- The client uses Composio v3 REST endpoints written from public docs. They are **not verified against the live API**. Test with a real key and adjust paths in `composio.ts` if responses differ.
- The key is server-only. Never send it to the browser or log it.
- Scope each user's calls by `userId`. Never accept a user ID from request input.
- Mock `fetch` in tests. Do not call the live API from CI.
- To change vendors, implement `IntegrationProvider` and select it in `factory.ts`.
