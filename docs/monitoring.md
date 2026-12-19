# Monitoring

Nothing in this document was exercised against AWS. The sandbox that produced it has no AWS credentials, no Docker daemon and no Postgres, so the Terraform passes `terraform validate` and the TypeScript is unit tested, but no alarm, dashboard, collector sidecar or migration task has run. Treat the thresholds and the first deploy as untested, and watch the first deploy.

## Logs

Apps log JSON with pino (`@agilesaas/observability`). Every line has `level` (the name, such as `error`), `service`, `time` and, when a span is active, `trace_id`, `span_id` and `trace_flags`. Each request carries a request ID. In AWS, container stdout goes to the CloudWatch log group `/ecs/<env>-<service>` with retention set by `log_retention_days`. VPC rejected traffic goes to `/vpc/<name>/flow`.

Find errors for a service:

```bash
aws logs tail /ecs/prod-web --since 1h --filter-pattern '{ $.level = "error" || $.level = "fatal" }'
```

Follow one request through the logs and X-Ray: copy `trace_id` from a log line. In the X-Ray console, search for the id as `1-<first 8 characters>-<remaining 24>` (`toXRayTraceId` in the package does the conversion).

Error tracking: uncaught exceptions and unhandled rejections are logged as `fatal` with the stack, then the process exits with code 1 so ECS replaces the task. Next.js request errors (`onRequestError` in `apps/web/src/instrumentation.ts` and `apps/admin/src/instrumentation.ts`) and MCP request failures are logged as `error` with the trace id. The query string is dropped from the logged path. All of these feed the error log alarm below.

## Health endpoints

| App        | Path          | Meaning                              |
| ---------- | ------------- | ------------------------------------ |
| web, admin | `/api/health` | Process is up                        |
| mcp-server | `/healthz`    | Process is up                        |
| mcp-server | `/readyz`     | Checks the database (503 on failure) |

The ALB target group uses these paths. ECS replaces tasks that fail them, and deployments roll back through the circuit breaker.

## Alarms and dashboards

The `monitoring` module creates, per environment, one SNS topic `<name>-alarms` (set `alarm_email` to subscribe and confirm the email AWS sends) and these alarms. Every alarm notifies the topic, and most also notify on recovery. Each alarm description names its runbook section below.

| Alarm                                 | Condition (default)                                                                                   | Runbook                                       |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `<name>-<svc>-cpu-high`               | ECS CPU average above 85% for 2 x 5 min                                                               | [ECS CPU high](#ecs-cpu-high)                 |
| `<name>-<svc>-memory-high`            | ECS memory average above 85% for 2 x 5 min                                                            | [ECS memory high](#ecs-memory-high)           |
| `<name>-<svc>-5xx-rate`               | Target 5xx above 5% of requests, 2 x 5 min, ignored under 20 requests per period                      | [ALB 5xx rate](#alb-5xx-rate)                 |
| `<name>-alb-5xx`                      | More than 10 ALB generated 5xx in 5 min                                                               | [ALB 5xx rate](#alb-5xx-rate)                 |
| `<name>-<svc>-response-time-p95`      | p95 target response time above 1 s for 3 x 5 min                                                      | [ALB response time](#alb-response-time)       |
| `<name>-<svc>-response-time-p99`      | p99 target response time above 3 s for 3 x 5 min                                                      | [ALB response time](#alb-response-time)       |
| `<name>-<svc>-unhealthy-hosts`        | Any unhealthy target for 3 x 1 min                                                                    | [ALB unhealthy hosts](#alb-unhealthy-hosts)   |
| `<name>-<svc>-error-logs`             | More than 10 `error` or `fatal` log lines in 5 min (log metric filter)                                | [Error logs](#error-logs)                     |
| `<name>-db-cpu-high`                  | RDS CPU average above 80% for 3 x 5 min                                                               | [RDS CPU high](#rds-cpu-high)                 |
| `<name>-db-connections-high`          | More than 60 connections for 2 x 5 min (`db_connections_alarm`)                                       | [RDS connections high](#rds-connections-high) |
| `<name>-db-free-storage-low`          | Free storage under 5 GiB                                                                              | [RDS free storage low](#rds-free-storage-low) |
| `<name>-db-replica-lag-<id>`          | Replica lag above 60 s for 5 min. One per replica from `module.database.replica_identifiers`          | [RDS replica lag](#rds-replica-lag)           |
| `<name>-redis-cpu-high-<node>`        | Redis engine CPU above 80% for 3 x 5 min                                                              | [Redis CPU high](#redis-cpu-high)             |
| `<name>-redis-memory-high-<node>`     | Redis memory above 80% for 2 x 5 min                                                                  | [Redis memory high](#redis-memory-high)       |
| `<name>-redis-evictions-<node>`       | One or more evicted keys in 5 min                                                                     | [Redis evictions](#redis-evictions)           |
| `<name>-waf-blocked-spike`            | The ALB web ACL blocked more than 500 requests in 5 min                                               | [WAF blocked spike](#waf-blocked-spike)       |
| `<name>-waf-cloudfront-blocked-spike` | The CloudFront web ACL blocked more than 500 requests in 5 min. Only when `enable_cloudfront` is true | [WAF blocked spike](#waf-blocked-spike)       |

`<svc>` is `web`, `admin` or `mcp`. Thresholds are module variables (`cpu_alarm_percent`, `alb_5xx_rate_percent`, `response_time_p95_seconds`, `db_connections_alarm`, `waf_blocked_alarm` and so on in `infra/terraform/modules/monitoring/variables.tf`). They are starting points, not measurements. Tune them after a week of real traffic.

Dashboards: `<name>-web`, `<name>-admin` and `<name>-mcp` (ECS CPU and memory, requests and 5xx, p95 and p99 response time, healthy and unhealthy hosts, error log count and the 20 most recent errors), and `<name>-platform` (ALB, RDS, Redis and WAF). They replace the single dashboard named `<name>` from earlier versions, which Terraform deletes on apply.

The log metric filter matches `{ $.level = "error" || $.level = "fatal" }` on `/ecs/<env>-<service>`, so it only counts lines written by pino (or the MCP error line, which uses the same shape). Stack traces printed by Node itself are not JSON and are not counted.

Gaps in coverage:

- `ReplicaLag` only exists for read replicas. `db_read_replica` is false by default in both envs (no code reads from a replica yet, so it is opt-in). The env passes `module.database.replica_identifiers` to the monitoring module, so each replica gets an alarm. A `terraform_data.monitoring_coverage` precondition in each env fails plan or apply if a replica has no alarm. Multi-AZ standbys publish no `ReplicaLag`. Nothing was applied to AWS, so the replica and alarm are validated by `terraform validate` only.
- The CloudFront alarm lives in `modules/monitoring-cloudfront`, called with the `us_east_1` provider, because CloudFront web ACL metrics are published in us-east-1 and an alarm can only notify an SNS topic in its own region. It has its own topic `<name>-alarms-us-east-1` and the same `alarm_email` subscription. That email subscription needs a separate confirmation click. The alarm uses dimensions `WebACL`, `Rule=ALL` and `Region=Global`. The AWS WAF metrics page says `Region` is "required for all protected resource types except for Amazon CloudFront distributions", so `Global` is not confirmed by the docs. Before relying on it, open CloudWatch in us-east-1, find the `AWS/WAFV2` metrics for the ACL and check its dimensions. If there is no `Region` dimension, set `region_dimension = null` in the module call. The CloudFront alarm is not on a dashboard.
- There is no pager integration, only email through SNS, and no synthetic checks.

## Runbooks

General first steps: open the dashboard of the service named in the alarm, check whether a deploy finished in the last 30 minutes (GitHub Actions, ECS service events), and read the error log lines for the window. A bad deploy is rolled back by the circuit breaker; to roll back by hand, point the service at the previous task definition revision with `aws ecs update-service --task-definition <family>:<revision>`.

### ECS CPU high

1. Check the dashboard: is request count up (load) or flat (a hot loop or slow dependency)?
2. Autoscaling targets 60% CPU, so a sustained 85% means the service is at `max_capacity` or scaling is too slow. Look at the service's desired and running count.
3. Load: raise `service_max_count`. Flat traffic: use a trace in X-Ray or a CPU profile to find the loop. A recent deploy is the usual cause, so roll back first.

### ECS memory high

1. Memory does not trigger autoscaling here. Watch for a steady climb (leak) or a step after a deploy.
2. Tasks that hit the limit are killed and restarted (look for `OutOfMemoryError: Container killed` in the service events and for `fatal` logs).
3. Short term: raise `memory` on the service module (Fargate sizes only allow certain cpu and memory pairs). Long term: find the leak, starting with the last deploy.

### ALB 5xx rate

The `-5xx-rate` alarms count responses the application returned. `<name>-alb-5xx` counts 502, 503 and 504 produced by the load balancer.

1. Application 5xx: open the service's error logs for the window and group by `msg` and `path`. Use `trace_id` to open the failing request in X-Ray.
2. Check dependencies the failing route uses: RDS (connections, CPU), Redis, Bedrock, Razorpay.
3. ALB 5xx with no target 5xx usually means no healthy targets (see unhealthy hosts) or a target timing out. Compare with the response time alarms.
4. If it started with a deploy, roll back.

### ALB response time

1. Compare p95 with p99. A high p99 only points at a few slow routes or cold dependencies. A high p95 means broad slowness.
2. Open slow traces in X-Ray (filter by response time) and see which downstream call dominates.
3. Check RDS CPU and connections and Redis CPU on the platform dashboard, then ECS CPU for the service.
4. Slow only on one route after a deploy: look for a missing index or an N+1 query in that change.

### ALB unhealthy hosts

1. In the EC2 console, target groups, check the failing target's health status reason (timeout, wrong status code).
2. `aws ecs describe-services` events show tasks being replaced. A task that fails its health check right after start has a boot problem: read the first log lines (missing secret, bad env validation, cannot reach RDS).
3. If the ADOT sidecar is the problem it is not `essential` and does not fail the task, but check that the app container is healthy anyway.
4. The circuit breaker rolls a failing deploy back. If it is not a deploy, check that the database and Redis security groups still allow the service.

### Error logs

1. Query the log group (Logs Insights): `fields @timestamp, level, msg, err.message, trace_id | filter level in ["error", "fatal"] | sort @timestamp desc | limit 50`.
2. `fatal` with `event: uncaughtException` or `unhandledRejection` means the task exited and was replaced. Fix the code path, the stack is in `err.stack`.
3. A burst from one route is usually a dependency outage. A steady trickle above the threshold means raising `error_log_alarm` or fixing a noisy log call. Do not lower the log level to silence it.
4. Do not paste log lines into tickets without checking them. Redaction covers authorization headers, cookies and fields named `password`, `token`, `secret` and `apiKey`, not arbitrary message text.

### RDS CPU high

1. Performance Insights (enabled on the instance) shows the top SQL by load. Find the query and its caller.
2. Common causes: a missing index after a migration, a report query on the primary, a retry storm.
3. Scale up `db_instance_class` only after the query is understood. A resize needs a maintenance window or a short outage.

### RDS connections high

1. Each service task holds a pool of up to 10 connections (`createDb` default), so connections are roughly tasks times 10. A scale-out can multiply this.
2. Check for leaked connections: Performance Insights, or `select state, count(*) from pg_stat_activity group by 1`. Many `idle in transaction` means a code path that does not finish its transaction.
3. The default threshold of 60 fits `db.t4g.micro`. Set `db_connections_alarm` to about 80% of `max_connections` for your instance class. Longer term, add RDS Proxy or cap pool sizes.

### RDS free storage low

1. Storage autoscaling is on (`max_allocated_storage`, default 100 GiB), so this alarm means growth outran the autoscaler or the cap was reached.
2. Find the large tables (`pg_total_relation_size`), the audit log and the ledger first. Check for long open transactions or replication slots holding WAL.
3. Raise `max_allocated_storage` and apply. Never delete rows from the ledger tables to free space.

### RDS replica lag

Only fires when `db_replica_identifiers` lists a replica.

1. Check the replica's CPU and the write rate on the primary. Large migrations and bulk loads cause lag.
2. Long queries on the replica can block replay. Check `pg_stat_activity` there.
3. Do not read balances or other consistency-sensitive data from a lagging replica.

### Redis CPU high

1. Redis is single threaded, so engine CPU saturates before node CPU. The main user is rate limiting (`RATE_LIMIT_STORE=redis`), one call per request.
2. Check request volume and the WAF alarm. An attack or a client loop drives both.
3. Move to a larger `redis_node_type`. Check for large keys or slow commands (`SLOWLOG GET`) if CPU is high with normal traffic.

### Redis memory high

1. The cache holds rate limit counters with a time to live, so memory should be small and flat. A rise means keys without expiry or a high-cardinality key space (for example one key per random client).
2. Check `INFO memory` and `DBSIZE` from a task with network access to the cache (no `execute-command` is enabled on the services, so use a temporary task).
3. Raise `redis_node_type` if the load is real.

### Redis evictions

Any eviction is alarmed on purpose. Evicted rate limit counters mean clients get fresh quotas, so limits loosen silently.

1. Treat it as memory pressure: follow Redis memory high.
2. Confirm the `maxmemory-policy` of the parameter group. The default for ElastiCache is `volatile-lru`, which evicts keys that have a TTL, and rate limit keys have one.

### WAF blocked spike

1. Open the web ACL in the WAF console, sampled requests, filter by blocked. The rule name says why (`AWSManagedRulesCommonRuleSet`, `rate-limit`, `webhook-rate-limit`, IP reputation).
2. A spike from one or a few IPs on `rate-limit` is an abusive client. The WAF already blocks it, so only act if it is also hurting latency.
3. A spike on `webhook-rate-limit` may be Razorpay retrying after failures. Check the webhook route for 5xx before treating it as an attack, and compare with Razorpay's delivery IPs.
4. A spike on a managed rule right after a release can be a false positive on a new endpoint. Check sampled requests against what the endpoint legitimately receives, and add a rule exclusion in the `waf` module instead of disabling the rule group.

## Traces

OpenTelemetry starts only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. With `enable_tracing = true` (the default in both envs) Terraform adds the AWS Distro for OpenTelemetry collector as a sidecar to each service task and sets `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` on the app container. Containers of an awsvpc task share a network namespace, so the app reaches the collector on localhost.

- The collector config is inline (`AOT_CONFIG_CONTENT` in the ecs-service module): an OTLP HTTP receiver on 4318, a batch processor and the `awsxray` exporter. The task role gets the AWS managed policy `AWSXrayWriteOnlyAccess`.
- The sidecar is not `essential`, so a collector crash does not take the app down, and traces are lost until it restarts. The app starts after the collector container has started (`dependsOn: START`, not healthy).
- Trace ids start with the epoch seconds (`xrayIdGenerator` in the observability package), which X-Ray requires.
- web and admin start the SDK from `instrumentation.ts`. Next.js emits its own spans for requests and routes once a tracer provider exists. mcp-server has no HTTP auto-instrumentation, so `traceHttp` wraps each request in one server span.
- Postgres: `@opentelemetry/instrumentation-pg` creates a `pg.connect` span per connection and a `pg.query:<VERB>` span per query, with `db.system.name`, `server.address`, `server.port` and `db.query.text`. The query text keeps its `$1` placeholders. Bound values and rows are never recorded (`enhancedDatabaseReporting` is false, no response hook). The instrumentation patches `pg` when it is loaded, so the SDK must start first. Next.js runs `instrumentation.ts` before any route and loads `pg` as an external package. mcp-server starts it from `src/instrument.ts`, preloaded with `node --import ./dist/instrument.js` (in `pnpm start` and the Dockerfile), because the bundle loads external packages before its own code.
- Failed queries: Drizzle error messages end with `params: <values>`, and libraries that trace themselves (Better Auth spans such as `db findOne user`) copy that message into the span status and exception event. `redactQueryParams` wraps the exporter and replaces everything after `params: ` in the status message, `exception.message` and `exception.stacktrace` with `[redacted]`. The rest of that stack trace is cut too. Use the app logs for it.
- Bedrock and other AI SDK calls: `@ai-sdk/otel` is registered in web when tracing is on (`registerAiTelemetry`), and the agent passes `AI_TELEMETRY` with `recordInputs: false` and `recordOutputs: false`. Spans such as `chat <model id>` carry the model, token usage and timings, and no prompt, system prompt, tool arguments or answer text. The MCP server only registers and runs tools and makes no model calls, so it does not register AI telemetry; add `registerAiTelemetry` to `apps/mcp-server/src/instrument.ts` if that changes. There is no setting to turn recording on. Change `AI_TELEMETRY` in `packages/ai/src/telemetry.ts` only after a privacy review.
- Only traces are exported. The SDK is started with no metric readers and no log processors, because the collector has only a traces pipeline.
- The image `public.ecr.aws/aws-observability/aws-otel-collector` is pinned in `adot_image` (v0.51.0, a tag that exists in the registry, never run here). Private subnets need the NAT gateway to pull it, or mirror it into ECR and change `adot_image`.
- Set `enable_tracing = false` to drop the sidecar.
- Trace ids from the ALB (`X-Amzn-Trace-Id`) are not propagated into the app, so a request has its own trace that starts at the service.

## Database migrations in deploys

`.github/workflows/deploy.yml` has three jobs: `build` (all images, including `agilesaas/migrate`), `migrate`, then `roll` for the three services. `migrate` registers a new revision of the `<env>-migrate` task definition with the new image, runs it with `aws ecs run-task`, waits for it to stop and reads the exit code of the `migrate` container. It fails the job, and so the run, when the task cannot be placed, does not stop within the waiter limit (10 minutes), or exits with anything other than 0. `roll` needs `migrate`, so no service changes on a failure.

- The task runs `pnpm db:migrate` from `packages/db/Dockerfile`, which keeps tsx, the workspace source and `packages/db/drizzle`. The app images do not contain these.
- It runs as the table owner. Secrets `MIGRATION_DATABASE_URL` and `APP_DB_PASSWORD` are injected by ECS from Secrets Manager, and `APP_DB_ROLE` is a plain variable (`agilesaas_app`). No service has access to them.
- The migration task has its own security group (tag `Name=<env>-migrate`), allowed on the database security group. The workflow reuses the subnets of the `web` service.
- Migrations run while the old release still serves traffic. Write them so the previous release keeps working (add columns before the code uses them, drop them a release later).
- Failed run: read `/ecs/<env>-migrate` in CloudWatch Logs. Drizzle records applied migrations, so after fixing the cause re-run the workflow. Do not paste the log blindly: a driver error can echo SQL text.
- The deploy role needs `ecs:RunTask`, `ecs:DescribeTasks` and `ec2:DescribeSecurityGroups` (added in `infra/terraform/bootstrap`). Existing accounts must re-apply bootstrap.
- First time in an account: push an image tagged `bootstrap` for `migrate` as well, or run the workflow once, before `terraform apply` of the full stack.

## RDS statement logging

The parameter group `<name>-...` sets `log_statement = none` and `log_min_error_statement = panic`. `pnpm db:migrate` runs `alter role <app role> password '...'` on every migration, so `log_statement = ddl` or `all` would write the app password to the Postgres log, and the default `log_min_error_statement = error` would repeat the statement if it failed. `mod` is not recommended either. With `log_min_error_statement = panic`, query errors in the RDS log show the error message but not the SQL, so debug a failing query from the app logs (trace id) or by reproducing it. Keep `none` unless the migrator stops sending the password in SQL text. If you ever suspect it was logged (for example someone changed the parameter by hand), rotate `APP_DB_PASSWORD` and run the migration task again. Changing the parameter group on an existing instance needs a reboot only for static parameters, and these two are dynamic.

## Product analytics

PostHog is optional. Set `NEXT_PUBLIC_POSTHOG_KEY` for the browser and `POSTHOG_KEY` for the server. See the [posthog-analytics skill](../.agents/skills/posthog-analytics/SKILL.md).

## Scaling

Each service scales on average CPU toward 60%, between `service_min_count` and `service_max_count`. Scale-out waits 60 seconds and scale-in waits 300 seconds.

## Not covered

No synthetic checks and no pager integration. Outgoing HTTP calls other than the AI SDK (Razorpay, Composio, SES, PostHog) and Redis are not traced. See also the notes under each section above.
