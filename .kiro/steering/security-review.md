---
inclusion: auto
name: security-review
description: Use before merging changes that touch auth, input handling, webhooks, secrets, headers, the admin app, AWS infrastructure or dependencies. A checklist tied to this repo's security package and Terraform.
---

# Security review

Review the diff against each item. Report findings with file and line.

## Application

- **Input.** Every route handler validates input with zod before use. Free text that is rendered goes through `@agilesaas/security` sanitizers. SQL goes through Drizzle, never string concatenation.
- **AuthN and AuthZ.** Server routes check the session and the resource owner (user or org). Admin pages call `requireAdmin()`. No role decided on the client.
- **Webhooks.** Verify signatures with the helpers in `@agilesaas/security` (constant-time compare) before parsing. Razorpay secrets come from env, never code.
- **Rate limits.** Public and auth endpoints use the rate limiter. The web middleware limiter is per-instance memory today. `RATE_LIMIT_STORE=redis` is validated by config but no app reads it yet, so do not assume cross-replica limits.
- **Headers and CSP.** Built in `@agilesaas/security/headers`. Do not widen `script-src`, `connect-src` or `frame-ancestors` without a written reason. Web currently needs `unsafe-inline` for scripts (documented in `apps/web/src/lib/security.ts`).
- **Secrets.** Nothing in git, logs or client bundles. Only `NEXT_PUBLIC_*` values reach the browser. Logs must not include tokens, passwords or full card data.
- **Audit.** Sensitive actions write to `audit_log` via the audit sink.
- **Admin.** Separate secret, cookie prefix and host from web. `ADMIN_EMAILS` and `ADMIN_IP_ALLOWLIST` are set in production.

## Infrastructure (Terraform)

- No `0.0.0.0/0` ingress except the ALB on 80 and 443. Tasks, RDS and Redis accept traffic only from security groups.
- RDS and Redis are encrypted, not public, and sit in private or database subnets.
- No static AWS keys. GitHub deploys through OIDC and a branch-scoped role.
- Secrets live in Secrets Manager and reach tasks through the `secrets` block, not plain `environment`.
- IAM policies name actions and resources. Justify every `*`.

## Dependencies and CI

- `pnpm audit --audit-level high` and gitleaks pass in CI.
- New packages are maintained, widely used and pinned through the lockfile.

## Output

List findings as: severity, location, risk, fix. If nothing is wrong, say what you checked.
