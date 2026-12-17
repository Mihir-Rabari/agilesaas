# 0002. Better Auth for authentication

Status: accepted

## Context

Products need email and password, social login, organizations, optional MFA and passkeys, and OAuth so MCP clients can authenticate. We want to own the data in our Postgres database and avoid per-user pricing.

## Decision

Use Better Auth, wrapped by `createAuth(config, db)` in `packages/auth`. Features switch on through config and `FEATURE_*` flags. The admin app builds its own instance with a separate secret and cookie prefix. The MCP server uses Better Auth's `mcp` plugin as the OAuth provider.

Pin `better-auth` to `~1.3.34`. From 1.4 the built-in `mcp` plugin moved to `@better-auth/oauth-provider`. Moving to it is a planned migration.

## Alternatives

- **Auth.js:** no organization or MFA support out of the box and less active for new features.
- **Clerk or Auth0:** fast to start, but hosted, priced per user and harder to run an admin app with separate trust.
- **Hand-rolled:** more risk, no benefit.

## Consequences

- Users, sessions and accounts live in our database, so backups and audits cover them.
- We carry upgrade work when Better Auth changes plugin APIs.
- Passkey and social flows need live verification with real providers.
