# Architecture

## Overview

```
                 Internet
                    |
        (optional) CloudFront + WAF
                    |
              WAF (regional)
                    |
             Application Load Balancer
          host-based routing, TLS (ACM)
        /           |              \
   web :3000    admin :3001     mcp :3100        ECS Fargate services (private subnets)
        \           |              /
         Postgres (RDS)      Redis (ElastiCache)  private and database subnets
```

Each app is its own container, service, target group and listener rule. A request reaches an app by host name (`example.com`, `admin.example.com`, `mcp.example.com`).

## Code layout

- `apps/web` serves marketing pages, the blog, docs, auth pages, the dashboard, the AI chat and the payment routes.
- `apps/admin` is a separate Next.js app. It has its own secret (`ADMIN_AUTH_SECRET`), cookie prefix and port, requires an allowlisted email, and can restrict by IP and MFA. It never imports from `apps/web`, and a test checks that.
- `apps/mcp-server` exposes the shared tool registry over MCP. Better Auth issues the OAuth tokens.
- `packages/*` hold shared logic. They ship TypeScript source and Next apps compile them with `transpilePackages`. The MCP server bundles them with tsup.

## Data flow for a tool call

1. A client (the dashboard chat or an MCP client) calls a tool by name.
2. The route authenticates the caller and builds a `ToolContext` with `userId` and `orgId`.
3. `ToolRegistry.execute` validates input with the tool's zod schema and runs it.
4. The tool uses a package such as `crm` or `integrations` through its interface.

## Configuration

`packages/config` parses `process.env` with zod and fails fast on bad values. Feature flags are `FEATURE_*` variables. In AWS, plain values come from the task definition and secrets come from Secrets Manager.

## Infrastructure

| Module       | Creates                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------- |
| network      | VPC, public, private and database subnets, NAT, S3 endpoint, REJECT flow logs                |
| ecr          | Immutable-tag repository with scan on push and lifecycle policy                              |
| ecs-cluster  | Fargate cluster with Container Insights                                                      |
| alb          | ALB, security group, HTTP listener (redirects when a certificate is set), HTTPS listener     |
| ecs-service  | Task definition, service, target group, listener rule, IAM roles, log group, CPU autoscaling |
| rds-postgres | Encrypted Postgres in database subnets, owner and app role passwords                         |
| redis        | Encrypted ElastiCache replication group                                                      |
| secrets      | Secrets Manager entries, empty shells for manual values plus Terraform-managed ones          |
| waf          | WAFv2 ACL with managed rule groups, IP rate rule, webhook rate rule                          |
| monitoring   | SNS topic, alarms for ECS, ALB, RDS, Redis, WAF and error logs, per-service dashboards       |
| cloudfront   | Optional distribution in front of the ALB                                                    |
| bootstrap    | State bucket, lock table, GitHub OIDC provider and deploy role (run once, local state)       |

`envs/dev` and `envs/prod` contain the same `main.tf`. Sizing and safety settings differ through tfvars (Multi-AZ, NAT per zone, deletion protection, instance sizes).

## Deploy path

Push to `main` or run the workflow by hand. GitHub Actions assumes the deploy role through OIDC, builds each image, pushes it to ECR with the commit SHA as the tag, registers a new task definition revision and waits for ECS to stabilize. The role can push images and update ECS services. It cannot change infrastructure.

## Limits

- Tracing is off in AWS until you set `OTEL_EXPORTER_OTLP_ENDPOINT` to a collector.
- The web rate limiter is per instance. See [status.md](status.md).
- Outbound traffic from private subnets uses NAT. Add VPC endpoints for ECR, Secrets Manager and CloudWatch Logs if NAT cost matters.
- Nothing here has been applied to a real AWS account.
