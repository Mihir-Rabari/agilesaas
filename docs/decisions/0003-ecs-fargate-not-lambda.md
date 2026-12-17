# 0003. ECS Fargate instead of Lambda

Status: accepted

## Context

The apps are Next.js servers and an MCP server that holds streamable HTTP connections. They talk to Postgres and Redis and have steady traffic. Several products will share the platform.

## Decision

Run each app as an ECS Fargate service behind one shared Application Load Balancer with host-based rules. Scale on CPU. Build one container image per app.

## Alternatives

- **Lambda with an adapter for Next.js:** scales to zero and costs less at low traffic. Cold starts affect SEO pages and auth. Database connections need a proxy. Streaming responses and long MCP sessions fit poorly. Adapters lag Next.js releases.
- **App Runner:** simpler, but fewer network controls (private database access needs a VPC connector) and no listener rules to share a load balancer.
- **EKS:** more power than needed and a large operations load.

## Consequences

- A fixed baseline cost: ALB, NAT gateway, at least one task per service and RDS. Dev uses one NAT and one task per service to limit it.
- The same container runs locally, in CI and in AWS.
- Lambda stays an option for event-driven jobs later. It does not need to replace these services.
