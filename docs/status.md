# Module status

IMPLEMENTED means the code exists and has automated tests. SCAFFOLD means the code exists but is thin, incomplete, or depends on a live service that has not been exercised. This file is the source of truth. Update it in the same commit as the change.

## Packages

| Module                 | Status      | What works                                                                                                           | Gaps                                                                     |
| ---------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| packages/config        | IMPLEMENTED | zod env schema, feature flags                                                                                        |                                                                          |
| packages/security      | IMPLEMENTED | Security headers and CSP builder, memory and Redis rate limiters, sanitizers, HMAC verification, audit logging       | Redis limiter tested with a fake client only                             |
| packages/db            | IMPLEMENTED | Drizzle schema, generated migrations, audit sink, PGlite test helper, ledger integrity triggers                      | Triggers tested on PGlite. Smoke workflow targets real Postgres, not run |
| packages/auth          | IMPLEMENTED | Better Auth factory with email, social, orgs, MFA and passkey toggles, MCP OAuth, email verification hook, user role | Social providers and passkeys not exercised against live providers       |
| packages/ai            | IMPLEMENTED | Tool registry, agent kit, chat route helper, example tools                                                           | Bedrock model not called live                                            |
| packages/payments      | IMPLEMENTED | Order creation, payment signature verification, webhook verification and event mapping                               | Live Razorpay not exercised                                              |
| packages/crm           | IMPLEMENTED | Contacts and deals on Postgres behind an interface, org-scoped API routes and a dashboard page in apps/web           |                                                                          |
| packages/erp           | IMPLEMENTED | Invoice and inventory records, line-level tax (inclusive or exclusive), invoice PDF (pdf-lib), double-entry ledger   | Invoices store tax and post a balanced ledger entry atomically           |
| packages/ui            | IMPLEMENTED | Button, Input, Label, Card, Badge, Dialog, Table, theme tokens                                                       |                                                                          |
| packages/integrations  | SCAFFOLD    | Composio v3.1 REST client behind `IntegrationProvider`, unit tested with mocked fetch                                | Paths and shapes checked against v3.1 docs, no live call made            |
| packages/analytics     | SCAFFOLD    | PostHog client and server wrappers with no-op fallback                                                               | Unit level only                                                          |
| packages/observability | SCAFFOLD    | pino logger, OpenTelemetry init, health endpoints, request IDs                                                       | Unit level only                                                          |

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
- **Razorpay webhook (fixed).** `/api/payments/webhook` verifies the signature, claims the event in `webhook_events`, and updates `payments` and `subscriptions` in one transaction. The claim key is a SHA-256 of the signed raw body. The `x-razorpay-event-id` header is ignored because the signature does not cover it, so a replayed body with a new header value is a no-op (tested, including a replayed `subscription.charged` after `subscription.halted`). Cancelled subscriptions are terminal. Events are also applied in time order: the parser reads the payload `created_at`, `subscriptions.last_event_at` holds the newest applied time, and an older event is ignored (tested: a stale `halted` after a newer `charged`). A genuinely new `subscription.charged` after `halted` has a newer time and reactivates. Events without a time apply in arrival order, and times have one-second resolution, so two events in the same second apply in arrival order. Tested on PGlite. Live Razorpay delivery is not exercised.
- **Redis rate limiting (fixed for node handlers).** `createRateLimiter` (`@agilesaas/security/redis`) returns a Redis limiter when `RATE_LIMIT_STORE=redis` and `REDIS_URL` is set, and falls back to memory if Redis errors, so during a Redis outage the limit is per replica (limit times replica count). `/api/chat` (20 per minute), `/api/contact` (5 per minute) and `/mcp` (120 per minute per client and per user) use it. The web middleware runs on the edge runtime and cannot use Redis, so its coarse 120 per minute limit stays per instance. Tested with a fake Redis client only. No Redis is available in the authoring sandbox, so a run against a real Redis is still open. The WAF rate rule (2000 requests per 5 minutes per IP) applies across replicas.
- **Admin identity.** Admin shares the user table with the web app. Access now also requires a verified email (`decideAccess`), and `ADMIN_REQUIRE_MFA` defaults to on in production. Access also requires `user.role = 'admin'` (a column added in migration 0009, set only by `pnpm bootstrap-admin`, and declared with `input: false` so sign-up and update-user cannot set it). The role is re-read from the database by `loadFreshAdminUser`. `ADMIN_EMAILS` stays as a second check, so both must agree. Web sign-up sends a verification link through the `MailProvider` (`verificationSender` in `apps/web/src/lib/mail.ts`, wired in `apps/web/src/lib/server.ts`). Password sign-in on the web app requires a verified email when `MAIL_PROVIDER` is `smtp` or `ses`, and is optional with the `console` provider because nobody can receive the link in local development (the console provider prints the message text outside production). Better Auth refuses `two-factor/enable` for a session whose email is unverified. Tested with a fake provider. SMTP and SES delivery of the link is not exercised against live services.
- **Client IP (fixed).** `clientIpFromForwarded` uses the right-most `X-Forwarded-For` entry for `TRUSTED_PROXY_HOPS`. Terraform sets it to 2 for web when CloudFront is enabled, else 1, and 1 for admin and MCP. A request with no usable client IP is keyed by socket address (MCP) or, on web, falls into one shared `anon:shared` bucket. That fails closed on purpose: User-Agent and similar headers are attacker chosen, so keying on them let a caller mint unlimited buckets. The cost is that a request flood without an IP can exhaust the shared bucket for other no-IP callers, which only happens when traffic bypasses the proxy chain. When `X-Forwarded-For` is present but shorter than `TRUSTED_PROXY_HOPS` (hops set higher than the real chain, so every client lands in the fallback), web and MCP log a warning at most once a minute. Tested.
- **Payments fulfilment (fixed).** `/api/payments/order` records each order in `payments`, and `/api/payments/verify` marks it verified for the owning user. Capture and subscription state come from webhooks only. Sign-up creates a personal organization (better-auth `databaseHooks.user.create.after`, only when organizations are enabled), and `/api/payments/order` creates one for existing users who have none, so a one-time capture activates a subscription for the user's first organization (tested end to end through the order and webhook routes).
- **Chat rate limit and quota.** The per-IP limit runs first. Then `/api/chat` counts each message against a per-user daily quota (`chat_usage`, UTC day, atomic upsert) set by the best active plan across the user's organizations: free 20, starter 100, growth 500, scale 2000 (`CHAT_DAILY_LIMITS` in `packages/db/src/chat-quota.ts`). Over the limit returns 429 with a message naming the plan. Tested on PGlite, and a parallel-request check is in the Postgres smoke suite (not run on real Postgres).
- **MCP server (fixed).** `/mcp` rejects requests whose `Origin` is not in `MCP_ALLOWED_ORIGINS` (comma separated, empty rejects all browser origins; requests without `Origin` are allowed) and rate limits per client before auth and per user after auth. Tested with in-process servers. Without `Origin` the check does not apply, so it is a browser control only and not authentication.
- **Deploy gate.** Deploy runs after CI succeeds on main (`workflow_run`). CI runs `pnpm audit:policy` (the ignore list must match the table below and must not be past its review date) and then `pnpm audit --audit-level high`, both blocking. See "Dependency audit" below.
- **Admin middleware.** It only checks cookie presence. Every console page must call `requireAdmin`, which verifies the session and audits.
- **Admin MFA (fixed).** `ADMIN_REQUIRE_MFA` blocks users without two-factor enabled. `/security/mfa` enrolls through the Better Auth twoFactor client (password, QR code, backup codes, TOTP verify) and sign-in asks for the code. The admin auth instance always loads the twoFactor plugin. Access decisions in the console layout, `requireAdmin` and the enrollment page re-read `emailVerified` and `twoFactorEnabled` from the database (`loadFreshAdminUser`) instead of trusting the session payload. The re-read catches stale state after enrollment or revocation. It does not prove that a session completed the second factor. For the two-factor session advisory (GHSA-xg6x-h9c9-2m83, fixed in better-auth 1.7), the control is the session cookie cache being off. `createAuth` sets `session.cookieCache.enabled = false` and a test pins it. Server-rendered components and the page guard are tested without a browser. Click-through behavior (the code step after `twoFactorRedirect`, the QR step) is not tested because the admin app has no DOM test environment, and there is no backup-code sign-in UI. Enrollment sits behind the allowlist and verified-email checks but not the MFA requirement, so a password-only session for a not-yet-enrolled admin can enroll an authenticator. Enroll immediately after bootstrap (see the runbook). The window closes once the real admin has enrolled.
- **ERP (fixed).** `calculateTax`, `renderInvoicePdf` and `LedgerService` (accounts, balanced append-only entries, reversal, trial balance) are tested on PGlite. Reversal is once per entry: `ledger_entries.reversal_of` has a unique index and `reverse` rejects a second call (a concurrent pair yields one success). Trial balance takes a currency (default INR) and `isBalanced` checks each currency separately. The database also enforces integrity: a deferred constraint trigger rejects an entry whose lines do not balance at commit, and triggers block UPDATE on `ledger_lines` and `ledger_entries` and block DELETE except as a cascade from the parent row (migration `0004_ledger_integrity_triggers`). A superuser or table owner can still disable triggers, so a dedicated application role without ownership is the stronger control and is not set up here. `InvoiceService.create` computes line-level tax, stores `subtotal`, `tax_total` and `total`, and posts one entry (debit 1100 receivable, credit 4000 revenue and 2100 tax payable, accounts created per organization on first use) in the same transaction, so a ledger failure leaves no invoice. Zero-total invoices post nothing. apps/web has session-authenticated routes under `/api/crm` (contacts, deals) and `/api/erp` (invoices create/list/get/PDF, inventory list) plus dashboard pages `/dashboard/crm` and `/dashboard/invoices`. They resolve the session's active organization (personal org fallback), return 403 when the user is not a member of it, rate limit per user and audit-log writes. Route tests cover 401, 403 and cross-org isolation. Not covered: status transitions, inventory writes and deal stage moves have no route or UI, and the pages are untested in a browser.
- **First admin (fixed).** `pnpm bootstrap-admin <email>` is a dry run by default. It prints the target database host and name and the account (id, name, creation time). Add `--yes` to write. The update and the `admin.bootstrap` audit row happen in one transaction, the audit `actorId` is `operator:<name>` (from `--operator`, `BOOTSTRAP_OPERATOR` or the OS user), and an already verified account writes nothing. It also grants the `admin` role and writes the role change in the same audit row. It promotes whichever account holds the email, even if its owner never opened the verification link, so the operator must check the account first. See [runbook-first-admin.md](runbook-first-admin.md). Tested on PGlite.
- **Postgres smoke suite (new, not run on real Postgres).** `packages/db/smoke/suite.ts` holds checks that need real database semantics: ledger triggers (unbalanced entry rejected at commit, UPDATE and DELETE blocked), webhook replay through `applyBillingEvent` (including two parallel deliveries on a real pool), organization delete cascade, `ledger_lines` account cascade (0007) and OAuth user FK cascade (0008). `test/smoke-pglite.test.ts` runs it on PGlite as part of `pnpm test` and passes. `smoke/postgres.smoke.test.ts` runs the same suite against `DATABASE_URL` and skips when it is unset. `.github/workflows/smoke.yml` starts a pinned `postgres:17.5-alpine` service container, runs `pnpm db:migrate`, then `pnpm --filter @agilesaas/db test:smoke`. Not run here: the workflow itself and the suite against real Postgres, because the authoring sandbox has no Docker or Postgres. The YAML was only parsed and the script names checked.
- **Analytics and observability.** Thin wrappers with unit tests only.

## Not verified against live services

- AWS Bedrock chat
- Razorpay checkout and webhook delivery
- Composio v3.1 endpoints (paths and request shapes match the docs, no live call made)
- SMTP and SES mail delivery, Redis rate limiting against a real Redis
- Admin MFA enrollment and sign-in in a browser
- Docker image builds
- Postgres smoke workflow (`smoke.yml`) and the smoke suite on real Postgres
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
- Not upgraded in that pass: TypeScript 7 (typescript-eslint supports `<6.1.0`), posthog-node 6.12 (inside the `minimumReleaseAge` window, so the policy is left unchanged). better-auth was upgraded afterwards, see below.
- Framework upgrade: Next 16.5.3 (web, admin), zod 4.6.7 everywhere, `@modelcontextprotocol/sdk` ^1.32, Tailwind 4.3.5 with `@tailwindcss/postcss`, `tailwind-merge` 3.7, `tw-animate-css` replacing `tailwindcss-animate`. Tailwind config is CSS-first in `packages/ui/src/styles.css` (`@theme inline`, dark variant, `container` utility); `tailwind.config.ts`, the preset and autoprefixer are gone. Renamed utilities were updated (`shadow-xs`, `outline-hidden`). The zod advisory GHSA-mrhx-c7xc-m3w5 is fixed by zod 4.6.7 and removed from the ignore list. Drizzle ORM 0.45.4 and drizzle-kit 0.31.11 are already the latest releases.
- Next 16 deprecates the `middleware` file name in favor of `proxy`, but `proxy` only runs on the Node runtime. Both apps keep `src/middleware.ts` on the edge runtime (warning at build) to preserve the edge behavior. Revisit when Next removes it.
- AI SDK upgrade: `ai` 7.1.10, `@ai-sdk/react` 4.0.206, `@ai-sdk/amazon-bedrock` 5.0.165 (newer patch releases were inside the `minimumReleaseAge` window). Migrated `maxSteps` to `stopWhen: isStepCount()`, `system` to `instructions`, `LanguageModelV1` to `LanguageModel`, `parameters` to `inputSchema`. `ai` 7 reads Zod 4 natively, so the `jsonSchema()` workaround in `ToolRegistry.toAiTools` is gone and a test checks the generated JSON Schema. The chat route now speaks the UI message stream protocol (`convertToModelMessages`, `createUIMessageStreamResponse`) and keeps only `text` parts from clients, so tool results cannot be forged. `useChat` uses `DefaultChatTransport` and `sendMessage` with local input state. Tests use `MockLanguageModelV4`; Bedrock is not exercised live.
- `posthog-js` and `ai` `skills` permissions are denied in `pnpm-workspace.yaml` (`permissions`).
- The `jsondiffpatch` override was removed with `ai` v4. The `postcss`, `@opentelemetry/propagator-jaeger` and `protobufjs@^8` overrides were removed because `pnpm audit` no longer reports them without the overrides.

No advisories are ignored. `pnpm audit --prod` reports no known vulnerabilities and `audit.ignore` is gone from `pnpm-workspace.yaml`. If an ignore is ever added again, list each id as a table row (`| GHSA-... | severity | component | applies | reason |`) in this section. `pnpm audit:policy` fails CI if the ignore list and the table differ, or if the review date passes.

Ignore review by: 2027-03-17

- better-auth 1.7.30 resolved all twelve previously ignored advisories (GHSA-x732-6j76-qmhm, GHSA-xg6x-h9c9-2m83, GHSA-p6v2-xcpg-h6xw, GHSA-9h47-pqcx-hjr4, GHSA-86j7-9j95-vpqj, GHSA-7w99-5wm4-3g79, GHSA-g38m-r43w-p2q7, GHSA-fmh4-wcc4-5jm3, GHSA-pw9m-5jxm-xr6h, GHSA-qq9h-g4jm-xgf3, GHSA-569q-mpph-wgww, GHSA-q84f-53jg-9ppm). Checked with `pnpm audit --prod` on 2026-12-18.
- better-auth installs `drizzle-kit` as an auto-installed peer. That pulled `@esbuild-kit/core-utils`, which pins esbuild 0.18 (GHSA-67mh-4wv8-2f99). `pnpm-workspace.yaml` overrides `@esbuild-kit/core-utils>esbuild` to `^0.28.2`. Remove the override when drizzle-kit drops `@esbuild-kit`.

### better-auth 1.7 and MCP OAuth migration

- better-auth is `~1.7.30` everywhere. The built-in `mcp` plugin is gone from `better-auth/plugins`. `createAuth` now loads `jwt` (with `disableSettingJwtHeader` and `disabledPaths: ["/token"]`), `mcp` from `@better-auth/mcp` (the OAuth 2.1 provider, bound to the `/mcp` resource) and `cimd` from `@better-auth/cimd` (Client ID Metadata Documents, profile `mcp-2026-07-28`). Dynamic client registration is off. `refreshTokenReuseInterval` is `0`, so a replayed refresh token revokes the family. Passkey comes from `@better-auth/passkey`.
- `AuthConfig.mcp` is `{ loginPage, consentPage, resource }`. `apps/web` has a `/consent` page (`ConsentForm`) and an auth client with `oauthProviderClient()` so sign-in and consent resume the authorization request. The consent page shows the client id, the redirect host and scopes as plain text.
- `apps/mcp-server` verifies bearer tokens with `requireMcpAuth` from `@better-auth/mcp` (signature, issuer, audience `<BETTER_AUTH_URL>/mcp`, expiry, DPoP). Opaque tokens are rejected. Discovery documents under `/.well-known/` are served by the Better Auth handler.
- Schema: migration `0005_drop_legacy_mcp_tables` drops the old `oauth_application`, `oauth_access_token` and `oauth_consent` tables, and adds `two_factor` lockout columns. Migration `0006_add_oauth_provider_tables` creates `jwks` and the `oauth_*` tables. Existing MCP tokens and consents are lost, so MCP clients must authorize again. The migrations were generated with `drizzle-kit` and were not run against a live Postgres here.
- Admin MFA: `twoFactor.enable` now needs `method: "totp"`. `session.cookieCache` stays disabled.
- Verified end to end (`apps/mcp-server/test/oauth-e2e.test.ts`, PGlite, real `createAuth` served through `toNodeHandler` next to `createMcpHttpServer`, MCP SDK client): CIMD metadata fetch, email sign-up, authorize with PKCE (S256), consent, token exchange, then `listTools` and `callTool` on `/mcp` with the issued JWT. The test also covers a `tools:read` token being refused on a `tools:write` tool, a tampered token and a missing token (401), a wrong PKCE verifier, an unregistered redirect URI and the unauthenticated redirect to the login page. Deleting the `requiredScope` check or the `resource` option in `createAuthenticator` makes it fail.
- Remaining gaps: the metadata fetch uses an injected transport (`AuthConfig.mcp.fetchClientMetadataResource`, which `createAuth` rejects when `NODE_ENV` is `production`) because CIMD client ids must be public https URLs and the default transport blocks loopback. The production transport, real Postgres, the Next.js `/consent` page driven by a browser, refresh token rotation and reuse revocation, and DPoP are not exercised. The MCP SDK stays on v1 for transport, so the `legacy: "reject"` stateless v2 profile from the Better Auth docs is not adopted.

### MCP tool scopes

- Scheme `tools:<verb>` (`tools:read`, `tools:write`), exported as `TOOL_SCOPES` from `@agilesaas/config`. Built-in tools require `tools:read`. `createAuth` grants these scopes through `AuthConfig.mcp.scopes` (default `DEFAULT_MCP_SCOPES`). Covered by tests in `packages/ai` and `apps/mcp-server`. Details in `docs/security.md`.
- Enforced labeling: `ToolRegistry.assertAllScoped()` runs in `createMcpHttpServer` (startup) and `buildMcpServer`, and `execute` refuses an unlabeled tool for scoped callers. In-process calls without `extra.scopes` still work. The e2e test also covers an expired token (401, clock moved past `exp`) and a `tools:write` only grant (can call write tools, refused on read tools, since scopes are independent).

## Security notes

The web app CSP allows `'unsafe-inline'` for scripts because pages are statically rendered and cannot carry a per-request nonce. This is documented in `apps/web/src/lib/security.ts` and [security.md](security.md). The admin app also allows it for Next.js bootstrap scripts but loads no third-party scripts.

## Changelog: latest and most secure versions pass (2026-12-18)

Moved:

- Node 24, pnpm 12, TypeScript 6, ESLint 10, vitest 5, tsup 9, pino 10, ioredis 6, posthog 6, OpenTelemetry, GitHub Actions and the Terraform AWS provider 6.
- Next 16, Tailwind 4, zod 4, `@modelcontextprotocol/sdk` 1.32.
- AI SDK 7 (`ai`, `@ai-sdk/react`, `@ai-sdk/amazon-bedrock`).
- better-auth 1.7 with MCP OAuth on `@better-auth/mcp`. All twelve ignored advisories are fixed, so `audit.ignore` is empty and the two rows once marked "Unproven" (GHSA-9h47-pqcx-hjr4, GHSA-fmh4-wcc4-5jm3) no longer exist. `pnpm audit --prod` is clean.

Review items closed in this pass:

- Ledger: deleting an organization failed once accounts had lines, because `ledger_lines.account_id` was `ON DELETE RESTRICT`. Migration `0007_ledger_lines_account_cascade` makes it `CASCADE`. Direct account deletes stay blocked by the `ledger_lines` delete trigger, and a test covers both paths.
- Ledger: reversal race detection checks SQLSTATE `23505` and the constraint name through the error cause chain instead of matching message text.
- Web edge middleware warns when `X-Forwarded-For` is shorter than `TRUSTED_PROXY_HOPS` and no longer applies the shared `/api/` rate limit to `/api/payments/webhook`. The webhook handler verifies the signature and deduplicates on the body hash.
- A test now pins that a new `subscription.charged` event reactivates a halted subscription.
- The admin MFA text names the cookie cache setting as the control for the two-factor advisory.
- MCP scopes: `authenticate` moved to `apps/mcp-server/src/authenticate.ts`, drops empty scope entries, and has tests with real signed tokens (valid, wrong audience, expired, no `sub`, no header, garbage). Tools may declare `requiredScope`, which `ToolRegistry.execute` enforces when the context carries `extra.scopes` (always set by the MCP server). The example tools now require `tools:read`. Superseded by the follow-up below: unlabeled tools are rejected for MCP.
- OAuth `user_id` FKs on `oauth_access_token`, `oauth_refresh_token` and `oauth_consent` cascade on user delete again (migration `0008_oauth_user_fk_cascade`), with a test.
- A test posts several entries per account and deletes the organization, covering both cascade paths through the append-only trigger.
- A test sends `/api/auth/token` through `auth.handler` and expects 404.

Decisions and accepted risks:

- Migration `0005` drops the legacy OAuth tables. Every MCP client must re-consent, and old tokens stop working. The drop is irreversible: take a database snapshot before the production rollout.
- Deleting an organization erases its ledger accounts, entries and lines (migration `0007`). This is intended for tenant offboarding. Products with financial retention duties must export or archive the ledger first, or soft-delete organizations instead.
- `refreshTokenReuseInterval: 0` is pinned as an option only. Family revocation on reuse is better-auth behavior and is not exercised end to end here.
- Consent page. The form submits only accept or deny, so the displayed values cannot change what is granted. The provider signs the consent query (`sig`, `exp`) and checks it when the form posts, so a forged link cannot change the grant. The consent page now looks up the client in `oauth_client` by `client_id` (registered or CIMD record), shows the stored name, and refuses a `redirect_uri` that is not in the stored redirect URIs, a scope outside the stored scopes (when the client has any), and unknown or disabled clients (`apps/web/src/lib/consent.ts`, tested on PGlite, and `oauth-e2e` pins that a CIMD client is stored with its name and redirect URIs). It still cannot verify the `sig` and `exp` on the consent query, which the provider checks when the form posts.
- `/api/payments/webhook` has no per-IP limit before signature verification. The route rejects bodies over 256 KiB before the HMAC check; the ALB or WAF should rate limit it.
- Routing all `/.well-known/*` to Better Auth is intended, so discovery documents registered by plugins are reachable.

Not upgraded:

- TypeScript 7, because typescript-eslint supports only `<6.1.0`.
- posthog-node 6.12 and newer patch releases of the AI SDK packages, because they are inside the `minimumReleaseAge` window.
- Next 16 `proxy` file convention, because it runs on Node only. Both apps keep `middleware.ts` on the edge.

Still unverified against live services:

- Amazon Bedrock model calls, Razorpay checkout and webhooks, Composio connect flow, SMTP and SES delivery, Redis rate limiting.
- Docker image builds, `terraform plan` and `apply` (only `terraform validate` runs here).
- The admin MFA browser flow (QR and code steps) and the OAuth and MCP authorization flow end to end.
- Migrations on a managed Postgres. Tests use PGlite.
