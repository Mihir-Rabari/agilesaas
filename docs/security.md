# Security

## Controls in the code

| Area          | Control                                                                                 | Where                                                             |
| ------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Headers       | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies        | `packages/security/src/headers.ts`                                |
| Input         | zod validation at every route, HTML escaping, URL and text sanitizers                   | route handlers, `packages/security/src/sanitize.ts`               |
| Rate limiting | Memory and Redis limiters behind one interface                                          | `packages/security/src/rate-limit.ts`                             |
| Webhooks      | HMAC verification with constant-time comparison                                         | `packages/security/src/webhook.ts`                                |
| Audit         | Sensitive and admin actions go to `audit_log`                                           | `packages/security/src/audit.ts`, `packages/db/src/audit-sink.ts` |
| Env           | Validated at startup, secrets server-side only                                          | `packages/config`                                                 |
| Auth          | Better Auth sessions, optional MFA and passkeys, OAuth for MCP                          | `packages/auth`                                                   |
| Admin         | Separate secret, cookie prefix and host. Email allowlist, optional IP allowlist and MFA | `apps/admin/src/lib`                                              |

## Known trade-offs

- **CSP `script-src 'unsafe-inline'`.** Next.js injects inline bootstrap scripts. Removing the directive needs per-request nonces, which forces dynamic rendering and loses static pages for SEO. Web and admin both accept this. Every other directive stays strict. The reasoning is documented in `apps/web/src/lib/security.ts`.
- **Per-instance rate limiter** in web middleware. Use the WAF rate rule for cross-replica protection until the Redis limiter is wired in.
- **Admin MFA** is enforced for users who have two-factor enabled. There is no enrollment screen, so enrolling needs a direct call to the Better Auth API.
- **Razorpay webhook** verifies and logs but does not change subscription state.

## Infrastructure controls

- ALB is the only public entry. ECS tasks, RDS and Redis accept traffic only from security groups, and sit in private or database subnets.
- RDS storage, Redis at rest and in transit, ECR and the state bucket are encrypted. ECR tags are immutable and images are scanned on push.
- WAF managed rules: common, known bad inputs, SQL injection, IP reputation, plus a rate rule.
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
