# Module status

IMPLEMENTED means the code exists and has automated tests. SCAFFOLD means the code exists but is thin, incomplete, or depends on a live service that has not been exercised. This file is the source of truth. Update it in the same commit as the change.

## Packages

| Module                 | Status      | What works                                                                                                         | Gaps                                                               |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| packages/config        | IMPLEMENTED | zod env schema, feature flags                                                                                      |                                                                    |
| packages/security      | IMPLEMENTED | Security headers and CSP builder, memory and Redis rate limiters, sanitizers, HMAC verification, audit logging     | Redis limiter tested with a fake client only                       |
| packages/db            | IMPLEMENTED | Drizzle schema, generated migration, audit sink, PGlite test helper                                                |                                                                    |
| packages/auth          | IMPLEMENTED | Better Auth factory with email, social, orgs, MFA and passkey toggles, MCP OAuth                                   | Social providers and passkeys not exercised against live providers |
| packages/ai            | IMPLEMENTED | Tool registry, agent kit, chat route helper, example tools                                                         | Bedrock model not called live                                      |
| packages/payments      | IMPLEMENTED | Order creation, payment signature verification, webhook verification and event mapping                             | Live Razorpay not exercised                                        |
| packages/crm           | IMPLEMENTED | Contacts and deals on Postgres behind an interface                                                                 |                                                                    |
| packages/erp           | IMPLEMENTED | Invoice and inventory records, line-level tax (inclusive or exclusive), invoice PDF (pdf-lib), double-entry ledger | Invoices do not yet store tax or post ledger entries automatically |
| packages/ui            | IMPLEMENTED | Button, Input, Label, Card, Badge, Dialog, Table, theme tokens                                                     |                                                                    |
| packages/integrations  | SCAFFOLD    | Composio v3.1 REST client behind `IntegrationProvider`, unit tested with mocked fetch                              | Paths and shapes checked against v3.1 docs, no live call made      |
| packages/analytics     | SCAFFOLD    | PostHog client and server wrappers with no-op fallback                                                             | Unit level only                                                    |
| packages/observability | SCAFFOLD    | pino logger, OpenTelemetry init, health endpoints, request IDs                                                     | Unit level only                                                    |

## Apps

| App             | Status      | What works                                                                                                                                                                 | Gaps                                |
| --------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| apps/web        | IMPLEMENTED | Marketing pages, blog and docs from MDX, SEO and AEO routes, auth pages, dashboard shell, security middleware                                                              | See scaffold list below             |
| apps/admin      | IMPLEMENTED | Separate auth, email allowlist, IP allowlist, MFA enforcement check and enrollment screen (`/security/mfa`), users, orgs, subscriptions, CRM, audit log, flags (read-only) | Enrollment UI untested in a browser |
| apps/mcp-server | IMPLEMENTED | Streamable HTTP MCP, OAuth through Better Auth, example tools, health endpoints                                                                                            | Example tools only                  |

## Infrastructure and tooling

| Item                    | Status      | Notes                                                                                            |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| infra/terraform modules | IMPLEMENTED | `terraform fmt` and `validate` pass for every module and both envs. No `plan` or `apply` was run |
| Deploy workflow         | SCAFFOLD    | `.github/workflows/deploy.yml` has not run against a real AWS account                            |
| Dockerfiles             | SCAFFOLD    | Written for web, admin and mcp-server. Images were not built in the authoring sandbox            |
| tools/create-saas       | IMPLEMENTED | Unit tested. Terraform edits for a new product are manual (printed by the tool)                  |
| Agent skills            | IMPLEMENTED | `.agents/skills`, mirrored to `.claude/skills` and `.kiro/steering`                              |

## Known scaffolds inside implemented modules

- **Contact form (fixed).** `/api/contact` sends through a `MailProvider` chosen by `MAIL_PROVIDER` (`console`, `smtp` with `SMTP_URL`, or `ses`). `MAIL_FROM` and `CONTACT_TO_EMAIL` are required for smtp and ses. Tested with a fake provider. SMTP and SES are not exercised against live services.
- **Razorpay webhook (fixed).** `/api/payments/webhook` verifies the signature, claims the event id in `webhook_events` (replays are no-ops), and updates `payments` and `subscriptions` in one transaction. Cancelled subscriptions are terminal. Tested on PGlite. Live Razorpay delivery is not exercised.
- **Redis rate limiting (fixed for node handlers).** `createRateLimiter` (`@agilesaas/security/redis`) returns a Redis limiter when `RATE_LIMIT_STORE=redis` and `REDIS_URL` is set, and falls back to memory if Redis errors. `/api/chat` (20 per minute), `/api/contact` (5 per minute) and `/mcp` (120 per minute per client and per user) use it. The web middleware runs on the edge runtime and cannot use Redis, so its coarse 120 per minute limit stays per instance. Tested with a fake Redis client only. The WAF rate rule (2000 requests per 5 minutes per IP) applies across replicas.
- **Admin identity.** Admin shares the user table with the web app. Access now also requires a verified email (`decideAccess`), and `ADMIN_REQUIRE_MFA` defaults to on in production. Web sign-up still has no verification email flow, so admin accounts must be verified through OAuth or by an operator running `pnpm bootstrap-admin`. A dedicated admin role column is not implemented.
- **Client IP (fixed).** `clientIpFromForwarded` uses the right-most `X-Forwarded-For` entry for `TRUSTED_PROXY_HOPS`. Terraform sets it to 2 for web when CloudFront is enabled, else 1, and 1 for admin and MCP. Requests with no usable client IP get a bucket keyed by socket address (MCP) or a hash of User-Agent and Accept-Language (web), not one shared bucket. The header hash is best effort because a caller can vary those headers.
- **Payments fulfilment (fixed).** `/api/payments/order` records each order in `payments`, and `/api/payments/verify` marks it verified for the owning user. Capture and subscription state come from webhooks only. A one-time capture activates a subscription for the user's first organization, so users without an organization get a payment record but no subscription.
- **Chat rate limit.** Applied per client IP in the route handler. There is still no per-user chat quota tied to billing.
- **MCP server (fixed).** `/mcp` rejects requests whose `Origin` is not in `MCP_ALLOWED_ORIGINS` (comma separated, empty rejects all browser origins; requests without `Origin` are allowed) and rate limits per client before auth and per user after auth. Tested with in-process servers.
- **Deploy gate.** Deploy runs after CI succeeds on main (`workflow_run`). CI runs `pnpm audit --audit-level high` and it blocks. See "Dependency audit" below.
- **Admin middleware.** It only checks cookie presence. Every console page must call `requireAdmin`, which verifies the session and audits.
- **Admin MFA (fixed).** `ADMIN_REQUIRE_MFA` blocks users without two-factor enabled. `/security/mfa` enrolls through the Better Auth twoFactor client (password, QR code, backup codes, TOTP verify) and sign-in asks for the code. The admin auth instance always loads the twoFactor plugin. Not exercised in a browser, and there is no backup-code sign-in UI.
- **ERP (fixed).** `calculateTax`, `renderInvoicePdf` and `LedgerService` (accounts, balanced append-only entries, reversal, trial balance; tables `ledger_*` with a one-sided line check) are tested on PGlite. Not wired into `InvoiceService` and there are no UI or API routes yet.
- **First admin (fixed).** `pnpm bootstrap-admin <email>` verifies the email and audits it. See [runbook-first-admin.md](runbook-first-admin.md). Tested on PGlite.
- **Analytics and observability.** Thin wrappers with unit tests only.

## Not verified against live services

- AWS Bedrock chat
- Razorpay checkout and webhook delivery
- Composio v3.1 endpoints (paths and request shapes match the docs, no live call made)
- SMTP and SES mail delivery, Redis rate limiting against a real Redis
- Admin MFA enrollment in a browser
- Docker image builds
- `terraform plan` and `terraform apply`

## Composio

`packages/integrations` targets REST v3.1 (`https://backend.composio.dev/api/v3.1`), checked against the live docs on 2026-12-17. Connect uses `POST /connected_accounts/link` (the older `POST /connected_accounts` is deprecated for Composio-managed OAuth). Listing uses `GET /connected_accounts?user_ids=` and execution uses `POST /tools/execute/{tool_slug}`. Source URLs are in the comment on `ComposioProvider` in `src/composio.ts`. Real responses, error bodies and rate limits remain unverified until a key is used.

## Dependency audit

`pnpm audit --audit-level high` ran on 2026-12-17. Before triage it reported 46 findings (19 high, 6 critical). After triage it blocks in CI with 0 unignored high or critical findings. Remaining low and moderate findings are not gating.

Fixed:

- `vitest` ^2.1.9 to ^4.1.12 (dev only). Clears the critical `vitest`, `tinypool` and `vite` advisories. All tests pass unchanged.
- `@opentelemetry/sdk-node` ^0.57.0 to ^0.217.0 and `exporter-trace-otlp-http` to ^0.217.0 (mcp-server, observability). Clears the Prometheus exporter and propagator advisories.
- `next-mdx-remote` ^5 to ^6 (web).
- `pnpm-workspace.yaml` overrides: `postcss >=8.5.18`, `jsondiffpatch >=0.7.6`, `@opentelemetry/propagator-jaeger >=2.12.1`, `protobufjs@^8 >=8.8.0`.

Accepted and ignored by GHSA id in `pnpm-workspace.yaml` (`audit.ignore`):

- **better-auth** (12 advisories, 2 critical, all in the ~1.3.34 line). Fixes need 1.4.x to 1.7, which dropped the MCP plugin this repo uses, so upgrading is a breaking migration, not a patch bump. Most findings are in plugins we do not enable (oidc-provider, oauth-provider, organization invitations, magic link, email OTP, device login). Ones that can affect this repo: the two-factor session cache bypass (GHSA-xg6x-h9c9-2m83, relevant to admin MFA), the MCP plugin refresh-token replay and `javascript:` redirect_uri XSS (GHSA-pw9m-5jxm-xr6h, GHSA-86j7-9j95-vpqj), OAuth auto-link to an unverified email (GHSA-g38m-r43w-p2q7), and rate limit bypasses (GHSA-x732-6j76-qmhm, GHSA-p6v2-xcpg-h6xw). Treat this as open risk. Mitigations in place: admin requires a verified email and an IP allowlist, and `/mcp` has an origin check and rate limits. Replacing the MCP plugin and moving to better-auth 1.7 is the real fix and should be scheduled.
- **zod** (GHSA-mrhx-c7xc-m3w5, memory exhaustion on oversized constrained collections). No 3.x patch exists, the fix is in zod 4, a breaking major. Input size is already capped at the HTTP layer.

## Security notes

The web app CSP allows `'unsafe-inline'` for scripts because pages are statically rendered and cannot carry a per-request nonce. This is documented in `apps/web/src/lib/security.ts` and [security.md](security.md). The admin app also allows it for Next.js bootstrap scripts but loads no third-party scripts.
