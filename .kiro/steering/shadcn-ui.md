---
inclusion: auto
name: shadcn-ui
description: Use when building or changing UI. Explains the shared shadcn/ui and Tailwind setup in packages/ui, how to add components, and how to retheme with CSS variables.
---

# shadcn/ui in this repo

Components live in `packages/ui/src/components` and are exported from `packages/ui/src/index.ts`. Apps import `@agilesaas/ui`. Never copy component code into an app.

## Add a component

1. From `packages/ui`, run `pnpm dlx shadcn@latest add <component>`. `components.json` is already configured (CSS variables, `lib-utils.ts` for `cn`).
2. Check the generated file imports `cn` from `../lib-utils` and uses only theme tokens (`bg-primary`, `text-muted-foreground`), never raw colors.
3. Export it from `src/index.ts`.
4. Write or extend a test if it has logic. Pure markup needs none.

Existing components: Badge, Button, Card, Dialog, Input, Label, Table.

## Retheme

Edit the CSS variables in `packages/ui/src/styles.css` (`:root` and `.dark`). Values are HSL triplets such as `--primary: 222 47% 11%`. Radius is `--radius`. Every app picks the change up. A product can override variables in its own `globals.css` after importing the shared styles.

## App setup

- Tailwind 4 is CSS-first: theme tokens live in `@agilesaas/ui/styles.css` (`@theme inline`). There is no `tailwind.config.ts`.
- `content` must include `../../packages/ui/src/**/*.{ts,tsx}` or classes are purged.
- Next config sets `transpilePackages: ["@agilesaas/ui"]` because packages ship TypeScript source.

## Guidelines

- Keep accessibility: labels on inputs, focus rings, keyboard-operable dialogs.
- Compose, do not fork. Use `className` and variants (`cva`) for changes.
