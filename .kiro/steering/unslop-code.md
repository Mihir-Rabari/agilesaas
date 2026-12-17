---
inclusion: auto
name: unslop-code
description: Use when writing or reviewing code in this repo. Strips generated-code bloat such as narrating comments, needless abstraction, defensive noise and dead code so changes stay small and idiomatic.
---

# Unslop code

## Remove

- Comments that restate the code (`// increment i`). Keep comments that explain why, a constraint, or a non-obvious trade-off.
- Wrapper functions, classes and factories used once. Inline them.
- Options, flags and config nobody asked for.
- `try/catch` that only logs and rethrows, or swallows errors. Catch only where you can handle or translate the error.
- Null checks for values the type system already guarantees. Validate at trust boundaries (HTTP input, env, webhooks) with zod, not everywhere.
- `any`, non-null assertions and `as` casts used to silence the compiler. Fix the type.
- Dead code, commented-out code, unused exports and TODOs with no owner.
- Barrel files and re-exports that add no value.
- Console logging. Use the pino logger from `@agilesaas/observability`.

## Keep the repo's conventions

- Env access goes through `@agilesaas/config` (zod), never `process.env` in feature code.
- Every integration sits behind an interface with env-driven provider selection.
- Tests live next to the package in `test/` and use vitest. Write one for every behavior you add.
- Names say what a thing is. No `utils`, `helpers`, `manager` or `data2`.

## Before finishing

Run `pnpm lint && pnpm typecheck && pnpm test`. Read your own diff and delete anything the task did not need.
