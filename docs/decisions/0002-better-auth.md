# 0002. Better Auth for authentication

Status: accepted

## Context

Products need email and password, social login, organizations, optional MFA and passkeys, and OAuth so MCP clients can authenticate. We want to own the data in our Postgres database and avoid per-user pricing.

## Decision

Use Better Auth, wrapped by `createAuth(config, db)` in `packages/auth`. Features switch on through config and `FEATURE_*` flags. The admin app builds its own instance with a separate secret and cookie prefix. The MCP server uses `@better-auth/mcp` (built on the OAuth 2.1 provider) with the `jwt` plugin, so MCP clients get JWT access tokens bound to the `/mcp` resource. Clients identify themselves through `@better-auth/cimd`. The MCP server verifies tokens with `requireMcpAuth`.

Track `better-auth` at `~1.7` (tilde range, bump deliberately). The old built-in `mcp` plugin was removed in 1.4, which had kept the repo on 1.3.34 and its open advisories. The migration to `@better-auth/mcp` is done and no advisories are ignored.

## Alternatives

- **Auth.js:** no organization or MFA support out of the box and less active for new features.
- **Clerk or Auth0:** fast to start, but hosted, priced per user and harder to run an admin app with separate trust.
- **Hand-rolled:** more risk, no benefit.

## Consequences

- Users, sessions and accounts live in our database, so backups and audits cover them.
- We carry upgrade work when Better Auth changes plugin APIs.
- Passkey and social flows need live verification with real providers.
