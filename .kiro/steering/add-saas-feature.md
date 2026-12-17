---
inclusion: auto
name: add-saas-feature
description: Use when adding a product feature end to end, such as a new table, API route, page and tool. Gives the order of work across db, package, app, tests and docs in this monorepo.
---

# Add a SaaS feature

Follow `karpathy-guidelines`. Start by writing the acceptance check as a test.

## Steps

1. **Flag (optional).** If the feature should be switchable, add `FEATURE_<NAME>` in `packages/config/src/flags.ts` and `.env.example`.
2. **Schema.** Edit `packages/db/src/schema.ts`. Run `pnpm db:generate` and commit the migration in `packages/db/drizzle`. Never edit generated SQL by hand. Tests can use `@agilesaas/db/testing` (in-memory PGlite with migrations).
3. **Domain logic.** Put it in a package behind an interface (see `packages/crm`: `types.ts` plus a Drizzle implementation). Apps depend on the interface.
4. **Route.** Add a handler in `apps/web/src/app/api/<name>/route.ts`. Validate with zod, check the session and owner, rate limit, write `audit_log` for sensitive actions. Get singletons from `apps/web/src/lib/server.ts`.
5. **UI.** Build pages with `@agilesaas/ui`. Keep server components by default and mark client components only when needed. Follow `shadcn-ui`.
6. **Agent or MCP exposure (optional).** Register a tool, see `mcp-tool-creation`.
7. **Analytics.** Capture one event per key user action, see `posthog-analytics`.
8. **Docs.** Update `docs/status.md` (IMPLEMENTED or SCAFFOLD) and the README module table if a module changed.

## Done when

`pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass and the new behavior has a test. Commit with a `feat:` prefix.
