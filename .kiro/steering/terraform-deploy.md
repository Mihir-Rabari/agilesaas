---
inclusion: auto
name: terraform-deploy
description: Use when changing AWS infrastructure in infra/terraform or deploying the apps. Covers module layout, bootstrap, plan and apply order, adding a service and the GitHub OIDC deploy workflow.
---

# Terraform and deploy

Layout: `infra/terraform/modules/*` (network, ecr, ecs-cluster, alb, ecs-service, rds-postgres, redis, secrets, waf, monitoring, cloudfront), `envs/dev` and `envs/prod` (same `main.tf`, different tfvars), `bootstrap` (state bucket, lock table, GitHub OIDC role).

## First time in an account

1. `cd infra/terraform/bootstrap && terraform init && terraform apply -var state_bucket_name=<unique> -var github_repository=<owner/repo>`.
2. Set the GitHub repository variables `AWS_REGION` and `AWS_DEPLOY_ROLE_ARN` (bootstrap output).
3. `cd ../envs/dev`, copy `backend.hcl.example` to `backend.hcl` and `terraform.tfvars.example` to `terraform.tfvars`, edit both.
4. `terraform init -backend-config=backend.hcl`, then create the ECR repos first: `terraform apply -target='module.ecr'`.
5. Push an image tagged `bootstrap` for each app, or run the deploy workflow once, then `terraform apply`.
6. Set secret values: `aws secretsmanager put-secret-value --secret-id agilesaas/dev/BETTER_AUTH_SECRET --secret-string '...'`. `DATABASE_URL` is managed by Terraform.

## Every change

`scripts/tf-validate.sh` (fmt check and validate for every module and env), then `terraform plan` and review it. Read plans for destroys of RDS, Redis or ECR.

## Add a service

Copy the `svc_web` module block in `envs/<env>/main.tf`, add an entry in `local.apps` and a `module.ecr` key, add its security group to the RDS and Redis allow lists, add the matrix entry in `.github/workflows/deploy.yml`. See `docs/new-saas.md`.

## Deploy

`.github/workflows/deploy.yml` builds each image, pushes `agilesaas/<app>:<git sha>` (tags are immutable), registers a new task definition revision and waits for ECS to be stable. It uses OIDC with no stored keys. Terraform ignores `desired_count` so autoscaling and deploys do not fight it.

## Rules

- No secrets in tfvars or state outputs you paste anywhere. State holds the generated DB password, so keep the bucket private.
- Keep prod protections on: `db_deletion_protection`, Multi-AZ, ALB deletion protection.
