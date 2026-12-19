# AgileSaaS

A TypeScript monorepo for building SaaS products fast. It ships a marketing site with SEO and AI-search support, a customer app, a separate admin app, an MCP server, shared packages for auth, billing, AI, CRM and security, and Terraform for AWS.

Status is tracked per module in [docs/status.md](docs/status.md). Some parts are scaffolds. Read it before you rely on a module.

## Layout

```
apps/
  web/          Next.js: landing, pricing, blog (MDX), docs, auth pages, dashboard, AI chat (port 3000)
  admin/        Standalone Next.js admin console with its own auth (port 3001)
  mcp-server/   MCP server over streamable HTTP, OAuth through Better Auth (port 3100)
packages/
  config  security  db  auth  ai  integrations  payments  crm  erp  ui  analytics  observability
infra/terraform/  AWS modules, dev and prod environments, state bootstrap
tools/create-saas/  Scaffolder behind `pnpm new-saas`
.agents/skills/  Playbooks for AI coding agents (mirrored to .claude and .kiro)
docs/            Architecture, decisions, security, monitoring, new-product guide
```

## Modules

| Module                 | Status                | Notes                                                                        |
| ---------------------- | --------------------- | ---------------------------------------------------------------------------- |
| packages/config        | IMPLEMENTED           | zod env validation and feature flags                                         |
| packages/security      | IMPLEMENTED           | headers and CSP, rate limiter (memory, Redis), sanitizing, HMAC, audit       |
| packages/db            | IMPLEMENTED           | Drizzle schema, migration, in-memory PGlite for tests                        |
| packages/auth          | IMPLEMENTED           | Better Auth factory: email, social, orgs, MFA and passkey toggles, MCP OAuth |
| packages/ai            | IMPLEMENTED           | Tool registry, agent kit, chat route helper. Bedrock not run live            |
| packages/payments      | IMPLEMENTED           | Razorpay orders, signature checks, webhooks update subscriptions             |
| packages/crm           | IMPLEMENTED           | Contacts and deals on Postgres                                               |
| packages/erp           | IMPLEMENTED (minimal) | Invoices, inventory, tax, invoice PDF, ledger. Not wired to UI or API routes |
| packages/ui            | IMPLEMENTED           | shadcn/ui components with CSS-variable theme                                 |
| packages/integrations  | SCAFFOLD              | Composio v3.1 client matched to the docs, no live call made                  |
| packages/analytics     | SCAFFOLD              | Thin PostHog wrappers                                                        |
| packages/observability | SCAFFOLD              | pino, OpenTelemetry init, health checks. Thin wrappers                       |
| apps/web               | IMPLEMENTED           | Contact form delivers via mail provider. Razorpay webhook updates billing    |
| apps/admin             | IMPLEMENTED           | MFA enrollment screen at `/security/mfa`. Not tested in a browser            |
| apps/mcp-server        | IMPLEMENTED           | Example tools only                                                           |
| infra/terraform        | IMPLEMENTED           | Validated with `terraform validate`. Never applied                           |

Not verified against live services: Bedrock chat, Razorpay checkout and webhooks, Composio calls, SMTP and SES, Redis rate limiting, Docker image builds and the GitHub Actions browser job, `terraform apply`.

Dependency audit: no advisories are ignored. CI blocks on `pnpm audit --audit-level high`. Details in [docs/status.md](docs/status.md#dependency-audit).

## Requirements

- Node 22 or newer (`.nvmrc` pins the version)
- pnpm 12.28 (`corepack enable` reads `packageManager`)
- Docker, for local Postgres and Redis
- Terraform 1.6 or newer and AWS credentials, only for infrastructure

## Run it locally

```bash
pnpm install
cp .env.example .env
```

Edit `.env`. At minimum set `BETTER_AUTH_SECRET` and `ADMIN_AUTH_SECRET` to random strings of 32 or more characters (`openssl rand -base64 36`), and `ADMIN_EMAILS` to your email for the admin app. Keep `LOG_LEVEL=info` in lowercase.

Next.js reads `.env` only from the app folder, so load the root file into your shell first:

```bash
docker compose up -d postgres redis
set -a; . ./.env; set +a
pnpm db:migrate
pnpm --filter @agilesaas/web dev      # http://localhost:3000
pnpm --filter @agilesaas/admin dev    # http://localhost:3001 (separate terminal, same shell setup)
pnpm --filter @agilesaas/mcp-server dev   # http://localhost:3100
```

The marketing pages, `/llms.txt`, `/robots.txt`, `/sitemap.xml` and `/api/health` work without a database. Sign-in, the dashboard, admin pages and the MCP server need Postgres and the migration.

`make dev`, `make up` and `make db-migrate` wrap these commands.

## Verify

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
scripts/tf-validate.sh
```

CI runs the same JavaScript checks, a Docker build of every image (nothing pushed) and a secrets scan (`.github/workflows/ci.yml`). Browser tests live in `tools/e2e` and run with `pnpm --filter @agilesaas/e2e install:browser` then `pnpm --filter @agilesaas/e2e test:e2e` against a migrated Postgres (`DATABASE_URL`). They are a separate workflow, `e2e.yml`, which also builds both apps and runs the production-mode CSP suite (`pnpm --filter @agilesaas/e2e test:csp`). Steps that need your AWS and provider accounts are in [docs/launch-checklist.md](docs/launch-checklist.md).

## Configure

All settings are environment variables, validated at startup by `packages/config`. `.env.example` lists every variable with comments. Feature flags (`FEATURE_*`) turn social login, organizations, MFA, passkeys, MCP, payments and AI on or off.

## Add a new product

```bash
pnpm new-saas my-product
pnpm install
pnpm --filter @agilesaas/my-product dev
```

This clones `apps/web` into `apps/my-product`, picks a free port and writes `products/my-product.env.example`. See [docs/new-saas.md](docs/new-saas.md) for branding, database and deployment steps.

## Deploy to AWS

Terraform builds a VPC, ECS Fargate services behind an ALB, RDS Postgres, Redis, Secrets Manager, WAF, CloudWatch alarms and dashboards, X-Ray tracing through an ADOT sidecar, a one-off migration task, with an optional CloudFront distribution. GitHub Actions deploys through OIDC with no stored AWS keys. The step-by-step guide is in the [terraform-deploy skill](.agents/skills/terraform-deploy/SKILL.md) and [docs/architecture.md](docs/architecture.md).

## Documentation

- [Architecture](docs/architecture.md)
- [Security](docs/security.md)
- [Monitoring](docs/monitoring.md)
- [Starting a new product](docs/new-saas.md)
- [Module status](docs/status.md)
- [Decision records](docs/decisions)
- [Contributing](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md)

## License

No license file is included yet. Add one before publishing.
