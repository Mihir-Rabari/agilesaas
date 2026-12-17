.PHONY: install dev check build test up down db-migrate tf-fmt tf-validate new-saas

install:
	pnpm install

dev:
	set -a; . ./.env; set +a; pnpm --filter @agilesaas/web dev

check:
	pnpm lint && pnpm typecheck && pnpm test

build:
	pnpm build

test:
	pnpm test

up:
	docker compose up -d postgres redis

down:
	docker compose down

db-migrate:
	set -a; . ./.env; set +a; pnpm db:migrate

tf-fmt:
	terraform -chdir=infra/terraform fmt -recursive

tf-validate:
	scripts/tf-validate.sh

new-saas:
	@test -n "$(NAME)" || (echo "usage: make new-saas NAME=my-product" && exit 1)
	pnpm new-saas $(NAME)
