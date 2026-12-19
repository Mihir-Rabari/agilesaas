# Contributing

## Setup

```bash
pnpm install
cp .env.example .env
```

Node 22 or newer and pnpm 12.28 are required. See the [README](README.md) for running the apps.

## Before you open a pull request

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
scripts/tf-validate.sh   # only when you changed infra/terraform
```

CI runs the first four plus a secrets scan. A pull request should leave all of them green.

## Conventions

- TypeScript strict mode. No `any` unless commented with a reason.
- Read env through `@agilesaas/config`. Add new variables to the schema and `.env.example`.
- Put integrations behind an interface and select the provider from env.
- Write a vitest test for each behavior you add. Tests live in the package's `test` folder.
- Do not hand-edit generated files (`pnpm-lock.yaml`, `packages/db/drizzle`, mirrored skills). Regenerate them.
- Run `pnpm format` before committing. Prettier config is in `.prettierrc.json`.
- Keep changes small and focused. Do not mix refactors with features.

## Commits

Use a type prefix and an imperative subject: `feat: add invoice export`, `fix: reject empty webhook body`. Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`.

## Docs

- Write plainly. See `.agents/skills/unslop-writing`. No em dashes.
- Update `docs/status.md` when a module changes between SCAFFOLD and IMPLEMENTED.
- Edit skills in `.agents/skills`, then run `scripts/sync-skills.sh` to refresh `.claude/skills` and `.kiro/steering`.

## Security

Follow `docs/security.md`. Do not commit secrets. Report vulnerabilities privately.

## AI agents

Agents follow [AGENTS.md](AGENTS.md). The same checks apply.
