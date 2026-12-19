# Security

## Controls in the code

| Area          | Control                                                                                                             | Where                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Headers       | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies                                    | `packages/security/src/headers.ts`                                |
| Input         | zod validation at every route, HTML escaping, URL and text sanitizers                                               | route handlers, `packages/security/src/sanitize.ts`               |
| Rate limiting | Memory and Redis limiters behind one interface                                                                      | `packages/security/src/rate-limit.ts`                             |
| Webhooks      | HMAC verification with constant-time comparison                                                                     | `packages/security/src/webhook.ts`                                |
| Audit         | Sensitive and admin actions go to `audit_log`                                                                       | `packages/security/src/audit.ts`, `packages/db/src/audit-sink.ts` |
| Env           | Validated at startup, secrets server-side only                                                                      | `packages/config`                                                 |
| Auth          | Better Auth sessions, optional MFA and passkeys, OAuth for MCP                                                      | `packages/auth`                                                   |
| Admin         | Separate secret, cookie prefix and host. Admin role, email allowlist, verified email, optional IP allowlist and MFA | `apps/admin/src/lib`                                              |

## MCP tool scopes

Scopes follow `tools:<verb>`. `tools:read` is for tools that only read data and `tools:write` is for tools that change data or have side effects. Both are exported as `TOOL_SCOPES` from `@agilesaas/config` and `@agilesaas/ai`. Set `requiredScope` on every tool you expose over MCP. This is enforced: `createMcpHttpServer` and `buildMcpServer` call `ToolRegistry.assertAllScoped()` and throw `ToolUnscopedError` naming the tools that lack one, and `execute` refuses an unlabeled tool for any caller that carries `extra.scopes`. Tools used only by the in-process AI agent may omit it. The built-in `get_current_time` and `add_numbers` require `tools:read`.

- The MCP server always sets `extra.scopes` from the token's `scope` claim, and `ToolRegistry.execute` rejects a call when the scope is missing. The client receives an `isError` result.
- In-process callers (the AI agent) do not set `extra.scopes` and skip the check.
- The OAuth provider only grants scopes it lists. `createAuth` lists the identity scopes plus `tools:read` and `tools:write` by default. Add product scopes of the same shape through `AuthConfig.mcp.scopes`, which replaces the default list, so keep the defaults you still need (`DEFAULT_MCP_SCOPES`).
- Scopes are independent. A grant with only `tools:write` can call tools that require `tools:write` and is refused on `tools:read` tools, and the reverse. Request both when a client needs both.
- Access tokens expire at their `exp` claim and `/mcp` answers 401 after that. Tested by moving the clock past `exp`.
- `AuthConfig.mcp.fetchClientMetadataResource` replaces the SSRF-pinned CIMD fetcher. It is test only, and `createAuth` throws if it is set when `NODE_ENV` is `production`.
- The consent page shows every requested scope, including these.

## Known trade-offs

- **CSP `style-src 'unsafe-inline'`.** Script policy no longer allows inline code (see [ADR 0005](decisions/0005-csp-without-unsafe-inline.md)), but styles still do because Next.js and the UI components emit inline `style` attributes. `script-src` has no `'unsafe-inline'` or `'unsafe-eval'` in production. Web prerendered pages carry SHA-256 hashes written at build time, and dynamic web routes and every admin route carry a per-request nonce. A new dynamic route must be added to `DYNAMIC_PREFIXES` in `apps/web/src/lib/security.ts`, otherwise it is treated as prerendered and has no nonce. `apps/web/test/csp-hashes.test.ts` fails when a new top-level app entry is in neither the prefix list nor the known static list, or when a `(marketing)` page uses `cookies()`, `headers()`, `connection()` or `force-dynamic`.
- **Per-instance rate limiter** in web middleware. Use the WAF rate rule for cross-replica protection until the Redis limiter is wired in.
- **Admin MFA** is enforced for users who have two-factor enabled. There is no enrollment screen, so enrolling needs a direct call to the Better Auth API.
- **Migration job credentials** are stored in Secrets Manager next to the app secrets. Restrict who can read `MIGRATION_DATABASE_URL` and `APP_DB_PASSWORD`, and do not attach them to any ECS service. Terraform state holds both passwords.

## Infrastructure controls

- ALB is the only public entry. ECS tasks, RDS and Redis accept traffic only from security groups, and sit in private or database subnets.
- RDS storage, Redis at rest and in transit, ECR and the state bucket are encrypted. ECR tags are immutable and images are scanned on push.
- WAF managed rules: common, known bad inputs, SQL injection, IP reputation, plus a general per-IP rate rule and a lower one for `/api/payments/webhook`. The webhook route also has an app-level per-IP limit before signature verification.
- Services connect to Postgres as a non-owner role (`DATABASE_URL`). The owner credentials (`MIGRATION_DATABASE_URL`) and `APP_DB_PASSWORD` are used only by the migration job, so a compromised service cannot disable the ledger triggers, drop tables or create objects. The smoke suite checks this on real Postgres in CI.
- Invoice payments lock the invoice row (`SELECT ... FOR UPDATE`) before reading the paid total, so concurrent payments cannot exceed the invoice total. Overpayment is rejected. Recording a payment needs an `owner` or `admin` role, is rate limited and is audit-logged.
- No static AWS credentials. The deploy role trusts GitHub OIDC for the named repository and branches only.
- Secrets reach containers through Secrets Manager references. The execution role can read only the secrets listed for that service.
- The admin listener rule can restrict by source IP (`admin_allowed_cidrs`).

## Operating practice

- Rotate `BETTER_AUTH_SECRET`, `ADMIN_AUTH_SECRET` and Razorpay secrets with `put-secret-value`, then redeploy.
- Terraform state contains the generated database password. Keep the state bucket private and restrict who can read it.
- CI runs `pnpm audit` and gitleaks. Treat a high severity audit finding as a blocker.
- Use the [security-review skill](../.agents/skills/security-review/SKILL.md) before merging risky changes.

## Reporting

Report vulnerabilities privately to the maintainers. Do not open a public issue with exploit details.
