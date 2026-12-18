# Module status

IMPLEMENTED means the code exists and has automated tests. SCAFFOLD means the code exists but is thin, incomplete, or depends on a live service that has not been exercised. This file is the source of truth. Update it in the same commit as the change.

## Packages

| Module                 | Status      | What works                                                                                                         | Gaps                                                               |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| packages/config        | IMPLEMENTED | zod env schema, feature flags                                                                                      |                                                                    |
| packages/security      | IMPLEMENTED | Security headers and CSP builder, memory and Redis rate limiters, sanitizers, HMAC verification, audit logging     | Redis limiter tested with a fake client only                       |
| packages/db            | IMPLEMENTED | Drizzle schema, generated migrations, audit sink, PGlite test helper, ledger integrity triggers                    | Triggers tested on PGlite, not on a managed Postgres               |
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
| apps/admin      | IMPLEMENTED | Separate auth, email allowlist, IP allowlist, MFA enforcement check and enrollment screen (`/security/mfa`), users, orgs, subscriptions, CRM, audit log, flags (read-only) | Click-through untested in a browser |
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
- **Razorpay webhook (fixed).** `/api/payments/webhook` verifies the signature, claims the event in `webhook_events`, and updates `payments` and `subscriptions` in one transaction. The claim key is a SHA-256 of the signed raw body. The `x-razorpay-event-id` header is ignored because the signature does not cover it, so a replayed body with a new header value is a no-op (tested, including a replayed `subscription.charged` after `subscription.halted`). Cancelled subscriptions are terminal. Not done: ordering by event time. A genuinely new `subscription.charged` after `halted` (a successful retry of a failed charge) must reactivate, and the parsed event carries no timestamp to tell it from a stale one, so only exact-body replays are blocked. Tested on PGlite. Live Razorpay delivery is not exercised.
- **Redis rate limiting (fixed for node handlers).** `createRateLimiter` (`@agilesaas/security/redis`) returns a Redis limiter when `RATE_LIMIT_STORE=redis` and `REDIS_URL` is set, and falls back to memory if Redis errors, so during a Redis outage the limit is per replica (limit times replica count). `/api/chat` (20 per minute), `/api/contact` (5 per minute) and `/mcp` (120 per minute per client and per user) use it. The web middleware runs on the edge runtime and cannot use Redis, so its coarse 120 per minute limit stays per instance. Tested with a fake Redis client only. No Redis is available in the authoring sandbox, so a run against a real Redis is still open. The WAF rate rule (2000 requests per 5 minutes per IP) applies across replicas.
- **Admin identity.** Admin shares the user table with the web app. Access now also requires a verified email (`decideAccess`), and `ADMIN_REQUIRE_MFA` defaults to on in production. Web sign-up still has no verification email flow, so admin accounts must be verified through OAuth or by an operator running `pnpm bootstrap-admin`. A dedicated admin role column is not implemented.
- **Client IP (fixed).** `clientIpFromForwarded` uses the right-most `X-Forwarded-For` entry for `TRUSTED_PROXY_HOPS`. Terraform sets it to 2 for web when CloudFront is enabled, else 1, and 1 for admin and MCP. A request with no usable client IP is keyed by socket address (MCP) or, on web, falls into one shared `anon:shared` bucket. That fails closed on purpose: User-Agent and similar headers are attacker chosen, so keying on them let a caller mint unlimited buckets. The cost is that a request flood without an IP can exhaust the shared bucket for other no-IP callers, which only happens when traffic bypasses the proxy chain. When `X-Forwarded-For` is present but shorter than `TRUSTED_PROXY_HOPS` (hops set higher than the real chain, so every client lands in the fallback), web and MCP log a warning at most once a minute. Tested.
- **Payments fulfilment (fixed).** `/api/payments/order` records each order in `payments`, and `/api/payments/verify` marks it verified for the owning user. Capture and subscription state come from webhooks only. A one-time capture activates a subscription for the user's first organization, so users without an organization get a payment record but no subscription.
- **Chat rate limit.** Applied per client IP in the route handler. There is still no per-user chat quota tied to billing.
- **MCP server (fixed).** `/mcp` rejects requests whose `Origin` is not in `MCP_ALLOWED_ORIGINS` (comma separated, empty rejects all browser origins; requests without `Origin` are allowed) and rate limits per client before auth and per user after auth. Tested with in-process servers. Without `Origin` the check does not apply, so it is a browser control only and not authentication.
- **Deploy gate.** Deploy runs after CI succeeds on main (`workflow_run`). CI runs `pnpm audit:policy` (the ignore list must match the table below and must not be past its review date) and then `pnpm audit --audit-level high`, both blocking. See "Dependency audit" below.
- **Admin middleware.** It only checks cookie presence. Every console page must call `requireAdmin`, which verifies the session and audits.
- **Admin MFA (fixed).** `ADMIN_REQUIRE_MFA` blocks users without two-factor enabled. `/security/mfa` enrolls through the Better Auth twoFactor client (password, QR code, backup codes, TOTP verify) and sign-in asks for the code. The admin auth instance always loads the twoFactor plugin. Access decisions in the console layout, `requireAdmin` and the enrollment page re-read `emailVerified` and `twoFactorEnabled` from the database (`loadFreshAdminUser`) instead of trusting the session payload. `createAuth` sets `session.cookieCache.enabled = false` and a test pins it, which is the precondition for ignoring GHSA-xg6x-h9c9-2m83. Server-rendered components and the page guard are tested without a browser. Click-through behavior (the code step after `twoFactorRedirect`, the QR step) is not tested because the admin app has no DOM test environment, and there is no backup-code sign-in UI. Enrollment sits behind the allowlist and verified-email checks but not the MFA requirement, so a password-only session for a not-yet-enrolled admin can enroll an authenticator. Enroll immediately after bootstrap (see the runbook). The window closes once the real admin has enrolled.
- **ERP (fixed).** `calculateTax`, `renderInvoicePdf` and `LedgerService` (accounts, balanced append-only entries, reversal, trial balance) are tested on PGlite. Reversal is once per entry: `ledger_entries.reversal_of` has a unique index and `reverse` rejects a second call (a concurrent pair yields one success). Trial balance takes a currency (default INR) and `isBalanced` checks each currency separately. The database also enforces integrity: a deferred constraint trigger rejects an entry whose lines do not balance at commit, and triggers block UPDATE on `ledger_lines` and `ledger_entries` and block DELETE except as a cascade from the parent row (migration `0004_ledger_integrity_triggers`). A superuser or table owner can still disable triggers, so a dedicated application role without ownership is the stronger control and is not set up here. Not wired into `InvoiceService` and there are no UI or API routes yet.
- **First admin (fixed).** `pnpm bootstrap-admin <email>` is a dry run by default. It prints the target database host and name and the account (id, name, creation time). Add `--yes` to write. The update and the `admin.bootstrap` audit row happen in one transaction, the audit `actorId` is `operator:<name>` (from `--operator`, `BOOTSTRAP_OPERATOR` or the OS user), and an already verified account writes nothing. It still verifies whichever account holds the email, because the web app does not prove email ownership, so the operator must check the account first. See [runbook-first-admin.md](runbook-first-admin.md). Tested on PGlite.
- **Analytics and observability.** Thin wrappers with unit tests only.

## Not verified against live services

- AWS Bedrock chat
- Razorpay checkout and webhook delivery
- Composio v3.1 endpoints (paths and request shapes match the docs, no live call made)
- SMTP and SES mail delivery, Redis rate limiting against a real Redis
- Admin MFA enrollment and sign-in in a browser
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
- Tooling and runtime upgrade (2026-12-18): Node 24 LTS (`.nvmrc`, three Dockerfiles, `engines`, `@types/node` 24), pnpm 12.30.1, turbo 2.11.17, TypeScript 6.0.3, ESLint 10 with `@eslint/js` 10, vitest 5.1.2, tsup 9, pino 10, ioredis 6, posthog-node 6.10.1, posthog-js 1.465.1, OpenTelemetry SDK 0.303, pglite 0.6.3, `@radix-ui/react-dialog` 1.3.5, `@aws-sdk/client-sesv2` 3.1192.0, GitHub Actions to current majors, Terraform AWS provider `~> 6.75` and random `~> 3.9` (lock files regenerated, `aws_region.name` replaced by `.region`).
- Not upgraded in that pass: TypeScript 7 (typescript-eslint supports `<6.1.0`), posthog-node 6.12 (inside the `minimumReleaseAge` window, so the policy is left unchanged), better-auth (later feature).
- Framework upgrade: Next 16.5.3 (web, admin), zod 4.6.7 everywhere, `@modelcontextprotocol/sdk` ^1.32, Tailwind 4.3.5 with `@tailwindcss/postcss`, `tailwind-merge` 3.7, `tw-animate-css` replacing `tailwindcss-animate`. Tailwind config is CSS-first in `packages/ui/src/styles.css` (`@theme inline`, dark variant, `container` utility); `tailwind.config.ts`, the preset and autoprefixer are gone. Renamed utilities were updated (`shadow-xs`, `outline-hidden`). The zod advisory GHSA-mrhx-c7xc-m3w5 is fixed by zod 4.6.7 and removed from the ignore list. Drizzle ORM 0.45.4 and drizzle-kit 0.31.11 are already the latest releases.
- Next 16 deprecates the `middleware` file name in favor of `proxy`, but `proxy` only runs on the Node runtime. Both apps keep `src/middleware.ts` on the edge runtime (warning at build) to preserve the edge behavior. Revisit when Next removes it.
- AI SDK upgrade: `ai` 7.1.10, `@ai-sdk/react` 4.0.206, `@ai-sdk/amazon-bedrock` 5.0.165 (newer patch releases were inside the `minimumReleaseAge` window). Migrated `maxSteps` to `stopWhen: isStepCount()`, `system` to `instructions`, `LanguageModelV1` to `LanguageModel`, `parameters` to `inputSchema`. `ai` 7 reads Zod 4 natively, so the `jsonSchema()` workaround in `ToolRegistry.toAiTools` is gone and a test checks the generated JSON Schema. The chat route now speaks the UI message stream protocol (`convertToModelMessages`, `createUIMessageStreamResponse`) and keeps only `text` parts from clients, so tool results cannot be forged. `useChat` uses `DefaultChatTransport` and `sendMessage` with local input state. Tests use `MockLanguageModelV4`; Bedrock is not exercised live.
- `posthog-js` and `ai` `skills` permissions are denied in `pnpm-workspace.yaml` (`permissions`).
- The `jsondiffpatch` override was removed with `ai` v4. The `postcss`, `@opentelemetry/propagator-jaeger` and `protobufjs@^8` overrides were removed because `pnpm audit` no longer reports them without the overrides.

Accepted and ignored by GHSA id in `pnpm-workspace.yaml` (`audit.ignore`). `pnpm audit:policy` fails CI if that list and the table below differ, or if the review date passes.

Ignore review by: 2027-03-17

Plugins loaded by `createAuth` here: `organization` (web), `two-factor` (admin, web when `FEATURE_MFA`), `passkey` (web when `FEATURE_PASSKEY`), `mcp` (mcp-server). Not loaded: oidc-provider, `@better-auth/oauth-provider`, magic link, email OTP, device authorization. Severity and fixed versions come from the GitHub advisory database, checked on 2026-12-17. "Applies" means the vulnerable code path is reachable with the plugins above.

| Advisory            | Severity | Component                              | Applies  | Reason it stays                                                                                                                                      |
| ------------------- | -------- | -------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| GHSA-xg6x-h9c9-2m83 | critical | two-factor, `session.cookieCache`      | No       | Only with the session cookie cache on. `createAuth` disables it and a test pins that. Admin also re-reads MFA state from the database on each check. |
| GHSA-pw9m-5jxm-xr6h | critical | mcp (refresh-token replay)             | Yes      | The MCP plugin is used by `apps/mcp-server`. Fix needs better-auth 1.6.11 or later, which is the migration below.                                    |
| GHSA-86j7-9j95-vpqj | high     | mcp (`javascript:` redirect_uri XSS)   | Yes      | Same as above. Fix needs 1.6.13 or later.                                                                                                            |
| GHSA-9h47-pqcx-hjr4 | high     | oidcProvider defaults                  | Unproven | Names oidcProvider, which is not loaded. The mcp plugin shares OIDC code, and this was not checked against its source.                               |
| GHSA-g38m-r43w-p2q7 | high     | OAuth auto-link to unverified email    | Yes      | Web enables social login when configured. Admin has no social providers and requires a verified email.                                               |
| GHSA-fmh4-wcc4-5jm3 | high     | organization invitations               | Unproven | The organization plugin is loaded on web. No invitation email flow is built, so invitations are not exposed in the UI.                               |
| GHSA-x732-6j76-qmhm | high     | rate limit and `disabledPaths` bypass  | Yes      | Built-in Better Auth limiter only. The WAF and the app limiters in route handlers are the backstop.                                                  |
| GHSA-p6v2-xcpg-h6xw | high     | IPv6 prefix rotation in the rate limit | Yes      | Same as above.                                                                                                                                       |
| GHSA-569q-mpph-wgww | high     | request `basePath` modification DoS    | Yes      | Availability only. Fix needs 1.4.2 or later.                                                                                                         |
| GHSA-7w99-5wm4-3g79 | high     | `@better-auth/oauth-provider` race     | No       | That package is not installed.                                                                                                                       |
| GHSA-qq9h-g4jm-xgf3 | high     | magic link and email OTP pre-hijack    | No       | Neither plugin is loaded.                                                                                                                            |
| GHSA-q84f-53jg-9ppm | high     | device login approval screen           | No       | The device authorization plugin is not loaded.                                                                                                       |

Why not upgrade now: the fixes need better-auth 1.4.x to 1.7. Whether 1.4 or later still ships the MCP plugin used by `apps/mcp-server` was not verified, and the repo notes say 1.4+ dropped it. A migration to a supported MCP auth path (for example the oauth-provider package) and to better-auth 1.6.22 or later is the real fix. It is scheduled work, tracked by the review date above: when the date passes CI fails until someone re-triages. Treat the "Yes" rows as open risk. Mitigations in place: admin requires an allowlisted, verified email, MFA and an IP allowlist, and `/mcp` has an origin check and rate limits.

## Security notes

The web app CSP allows `'unsafe-inline'` for scripts because pages are statically rendered and cannot carry a per-request nonce. This is documented in `apps/web/src/lib/security.ts` and [security.md](security.md). The admin app also allows it for Next.js bootstrap scripts but loads no third-party scripts.
