# syntax=docker/dockerfile:1
# Migration image. Runs `pnpm db:migrate` as a one-off ECS task before the services roll.
# Build from the repository root: docker build -f packages/db/Dockerfile -t agilesaas-migrate .
#
# Unlike the app images this keeps dev dependencies, because db:migrate runs through tsx, and it keeps
# the whole workspace source (the script imports ../src and reads packages/db/drizzle).
FROM node:24-alpine
RUN npm install -g pnpm@12.30.1
WORKDIR /repo
ENV NODE_ENV=production CI=true
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
# NODE_ENV=production is set after install so pnpm still installs tsx (a dev dependency).
RUN NODE_ENV=development pnpm install --frozen-lockfile --filter @agilesaas/db... \
  && chown -R node:node /repo
USER node
# MIGRATION_DATABASE_URL, APP_DB_ROLE and APP_DB_PASSWORD come from the task definition.
CMD ["pnpm", "db:migrate"]
