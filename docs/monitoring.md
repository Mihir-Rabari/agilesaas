# Monitoring

## Logs

Apps log JSON with pino (`@agilesaas/observability`). Each request carries a request ID. In AWS, container stdout goes to the CloudWatch log group `/ecs/<env>-<service>` with retention set by `log_retention_days`. VPC rejected traffic goes to `/vpc/<name>/flow`.

Find errors for a service:

```bash
aws logs tail /ecs/prod-web --since 1h --filter-pattern '{ $.level = "error" }'
```

## Health endpoints

| App        | Path          | Meaning                              |
| ---------- | ------------- | ------------------------------------ |
| web, admin | `/api/health` | Process is up                        |
| mcp-server | `/healthz`    | Process is up                        |
| mcp-server | `/readyz`     | Checks the database (503 on failure) |

The ALB target group uses these paths. ECS replaces tasks that fail them, and deployments roll back through the circuit breaker.

## Alarms and dashboard

The `monitoring` module creates, per environment:

- Per service: CPU above 85% for 10 minutes, more than 10 target 5xx responses in 5 minutes, any unhealthy host for 3 minutes.
- RDS: CPU above 80% for 15 minutes, free storage under 2 GiB.
- An SNS topic `<name>-alarms`. Set `alarm_email` to subscribe, and confirm the email AWS sends.
- A dashboard named `<name>` with ECS CPU and memory per service, ALB requests and 5xx, and RDS CPU and connections.

## Traces

OpenTelemetry starts only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Terraform does not set it, so tracing is off in AWS until you run a collector (for example the AWS Distro for OpenTelemetry sidecar) and add the variable to the service `environment`.

## Product analytics

PostHog is optional. Set `NEXT_PUBLIC_POSTHOG_KEY` for the browser and `POSTHOG_KEY` for the server. See the [posthog-analytics skill](../.agents/skills/posthog-analytics/SKILL.md).

## Scaling

Each service scales on average CPU toward 60%, between `service_min_count` and `service_max_count`. Scale-out waits 60 seconds and scale-in waits 300 seconds.

## Not covered

No synthetic checks, no log-based metric filters and no pager integration. Add them when you have traffic patterns to alert on.
