# 0001. Stack choices

Status: accepted

## Context

The framework must let one small team ship several SaaS products that share auth, billing, AI and admin code, and deploy them on AWS.

## Decision

- **pnpm workspaces and Turborepo** for the monorepo. pnpm gives strict dependency isolation and fast installs. Turborepo caches and orders `build`, `test` and `typecheck`.
- **TypeScript everywhere**, so packages share types between apps, the MCP server and tests.
- **Next.js App Router** for web and admin. It gives server rendering for SEO, route handlers for APIs and one deployable per app.
- **Workspace packages ship TypeScript source** (`main` points at `src`). There is no per-package build step. Next apps use `transpilePackages`. Only the MCP server bundles, with tsup, because it runs as plain Node.
- **zod** for env and input validation, **vitest** for tests, **pino** for logs.
- **Version pins.** TypeScript 5.9, zod 3, vitest 2, ESLint 9, Tailwind 3.4, AI SDK 4 and Better Auth 1.3. These keep the shadcn classic setup, the Better Auth MCP plugin and the `ai` provider packages compatible.

## Alternatives

- npm or yarn workspaces: weaker isolation, slower installs.
- Nx: more features than a three-app repo needs.
- Building each package to `dist`: more config and slower feedback for little gain at this size.

## Consequences

- Packages cannot be published as they are. Publishing needs a build step.
- Upgrading the pinned majors is a deliberate task, not drift.
