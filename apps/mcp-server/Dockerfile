# syntax=docker/dockerfile:1
# Build from the repository root: docker build -f apps/mcp-server/Dockerfile -t agilesaas-mcp .
FROM node:24-alpine AS base
RUN npm install -g pnpm@12.28.0
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/mcp-server/package.json apps/mcp-server/
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter @agilesaas/mcp-server...

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/mcp-server apps/mcp-server
RUN pnpm --filter @agilesaas/mcp-server build

FROM node:24-alpine AS runner
ENV NODE_ENV=production MCP_PORT=3100
WORKDIR /repo
RUN addgroup -S app && adduser -S app -G app
# pnpm node_modules use relative symlinks, so the workspace layout is copied as built.
COPY --from=build --chown=app:app /repo/node_modules ./node_modules
COPY --from=build --chown=app:app /repo/apps/mcp-server/node_modules ./apps/mcp-server/node_modules
COPY --from=build --chown=app:app /repo/apps/mcp-server/dist ./apps/mcp-server/dist
COPY --from=build --chown=app:app /repo/apps/mcp-server/package.json ./apps/mcp-server/package.json
WORKDIR /repo/apps/mcp-server
USER app
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3100/healthz || exit 1
CMD ["node", "--import", "./dist/instrument.js", "dist/main.js"]
