# 0004. Drizzle ORM on Postgres

Status: accepted

## Context

We need typed queries, plain SQL migrations that reviewers can read, and fast tests without a database server. Better Auth needs an adapter for the same database.

## Decision

Use Drizzle ORM with Postgres. The schema is `packages/db/src/schema.ts`. `drizzle-kit generate` writes SQL migrations to `packages/db/drizzle`, and `pnpm db:migrate` applies them. Production uses `pg`. Tests use PGlite (in-memory Postgres) through `@agilesaas/db/testing`, running the real migrations.

## Alternatives

- **Prisma:** good tooling, but a heavier runtime and a generated client step in every package.
- **Kysely or raw SQL:** more control, no schema-driven migrations.
- **MongoDB:** weak fit for billing, CRM and audit data that need joins and transactions.

## Consequences

- Schema changes are SQL files in git. Never edit a generated migration by hand. Generate a new one.
- Tests are fast and need no Docker.
- Drizzle's API has changed between minor versions. Pin and upgrade deliberately.
