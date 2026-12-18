# Launch checklist

Steps that need your AWS account, your provider accounts or your inbox. None of them was run by the authoring sandbox, which has no AWS credentials, no Docker daemon and no outbound access to Razorpay, Composio or a mail provider. Run them in order, tick each one, and stop at the first failure. Replace `dev` with `prod` for production, and run `dev` first.

Values in `UPPER_CASE` are yours to fill in. Never paste secret values into a chat, an issue or a commit. Use `read -s` or a file with mode 600 so they stay out of shell history.

## 0. Production settings in the Terraform environments

`infra/terraform/envs/*/main.tf` now sets the values the apps need in production. You choose them in `terraform.tfvars` (see `terraform.tfvars.example`). `terraform plan` fails with a message when a required one is missing, so a deploy cannot reach a task that refuses to start.

- [ ] Mail. The web app refuses `MAIL_PROVIDER=console` in production (`apps/web/src/instrumentation.ts`). Set `mail_provider` (`ses`, the default, or `smtp`), `mail_from` and `contact_to_email`. Only the web service gets these.
- [ ] SES. Set `ses_identity_arn` to the verified identity in the same region as `region` (for example `arn:aws:ses:us-east-1:ACCOUNT:identity/example.com`). Terraform grants the web task role `ses:SendEmail` on that one ARN, and only when the From address equals `mail_from` (condition `ses:FromAddress`). Nothing else gets SES access.
- [ ] SMTP. With `mail_provider = "smtp"` Terraform creates an empty `SMTP_URL` secret and passes it to web. Set its value in step 4. With `ses` the secret does not exist.
- [ ] Feature flags. The `features` object sets all seven `FEATURE_*` variables on web, admin and mcp, so the admin feature-flags page shows the real state. Defaults: organizations, mcp and ai on, the rest off. The CRM, invoices and inventory pages need `organizations = true`. `social_login = true` also needs `GOOGLE_CLIENT_ID` or `GITHUB_CLIENT_ID`, which Terraform does not set, so leave it off until you add them.
- [ ] Razorpay. Set `razorpay_key_id` (public) together with `features.payments = true`. Plan fails if payments is on without a key id. `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` already exist as Secrets Manager entries (step 4). Because every service validates `FEATURE_PAYMENTS`, admin and mcp also receive `RAZORPAY_KEY_SECRET`, and only while payments is on.
- [ ] After editing, run `scripts/tf-validate.sh`. These checks and the IAM policy were validated by `terraform validate` only. No `plan` or `apply` was run, so read the plan for the web task role policy before you apply.

## 1. Tools and accounts

- [ ] AWS CLI v2, Terraform 1.x (see `infra/terraform/*/versions.tf`), Docker, `jq`, `gh`.
- [ ] `aws sts get-caller-identity` shows the account and role you mean to deploy to.
- [ ] The GitHub repository exists and you can edit its variables and environments.

## 2. Terraform bootstrap (state bucket, lock table, GitHub OIDC role)

Run once per AWS account.

```sh
cd infra/terraform/bootstrap
terraform init
terraform plan \
  -var state_bucket_name=UNIQUE_STATE_BUCKET \
  -var github_repository=OWNER/REPO
# Set -var create_github_oidc_provider=false if the account already has token.actions.githubusercontent.com.
terraform apply \
  -var state_bucket_name=UNIQUE_STATE_BUCKET \
  -var github_repository=OWNER/REPO
terraform output
```

- [ ] Read the plan. It should create one S3 bucket (versioned, encrypted, public access blocked), one DynamoDB table, the OIDC provider (unless disabled) and the deploy role.
- [ ] Bootstrap state is local (`terraform.tfstate` in this directory). Keep that file somewhere safe, or move it to the new bucket with `terraform init -migrate-state` after adding a backend block.
- [ ] Set repository variables from the outputs:

```sh
gh variable set AWS_REGION --body us-east-1
gh variable set AWS_DEPLOY_ROLE_ARN --body "$(terraform output -raw deploy_role_arn)"
```

- [ ] Create GitHub environments `dev` and `prod` (Settings, Environments). Add required reviewers to `prod`.

## 3. Environment plan and apply

```sh
cd infra/terraform/envs/dev
cp backend.hcl.example backend.hcl        # set bucket to UNIQUE_STATE_BUCKET
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars`: the three domains, `admin_emails` (your address), `alarm_email`, `certificate_arn` for HTTPS, and the mail, Razorpay and `features` settings from step 0. Keep `admin_require_mfa = true`.

```sh
terraform init -backend-config=backend.hcl
terraform plan -out=tfplan
terraform show tfplan | less
terraform apply tfplan
terraform output
```

- [ ] The plan creates ECR repositories (`agilesaas/web`, `admin`, `mcp`, `migrate`), VPC, ALB, WAF, RDS, Redis, ECS services, Secrets Manager entries, the migration task and the monitoring module. It does not destroy anything on a first run.
- [ ] RDS and NAT gateways cost money from the moment they exist. Check the plan size before applying.
- [ ] Record `alb_dns_name`. Create DNS records for the three domains that point at it (CNAME, or alias in Route 53). Terraform does not manage DNS.
- [ ] The services start with image tag `bootstrap`, which does not exist yet. They stay unhealthy until step 5 pushes real images. That is expected.

## 4. Secrets

Terraform creates empty secret entries. Set each value, one command per secret. `read -s` keeps the value out of history.

```sh
for name in BETTER_AUTH_SECRET ADMIN_AUTH_SECRET; do
  aws secretsmanager put-secret-value \
    --secret-id "agilesaas/dev/$name" \
    --secret-string "$(openssl rand -base64 48)"
done
```

`BETTER_AUTH_SECRET` and `ADMIN_AUTH_SECRET` must differ and be at least 32 characters. Changing either later signs everyone out.

```sh
read -rs RZP_SECRET && aws secretsmanager put-secret-value --secret-id agilesaas/dev/RAZORPAY_KEY_SECRET --secret-string "$RZP_SECRET"; unset RZP_SECRET
read -rs RZP_HOOK && aws secretsmanager put-secret-value --secret-id agilesaas/dev/RAZORPAY_WEBHOOK_SECRET --secret-string "$RZP_HOOK"; unset RZP_HOOK
read -rs COMPOSIO && aws secretsmanager put-secret-value --secret-id agilesaas/dev/COMPOSIO_API_KEY --secret-string "$COMPOSIO"; unset COMPOSIO
```

- [ ] Secrets you do not use (`POSTHOG_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`) still need a version, because ECS refuses to start a task whose secret has none. Store a placeholder such as `unused`. For Google and GitHub, also leave the matching client id unset so the provider stays off. Replace the placeholder when you enable the provider.
- [ ] With `mail_provider = "smtp"`, also set `SMTP_URL` (step 7). The web task cannot start while that secret has no value.
- [ ] `DATABASE_URL`, `MIGRATION_DATABASE_URL` and `APP_DB_PASSWORD` are written by Terraform from the RDS module. Do not edit them.
- [ ] Confirm nothing is empty: `aws secretsmanager list-secrets --filter Key=name,Values=agilesaas/dev --query 'SecretList[].[Name,LastChangedDate]' --output table`.

## 5. Build and push images, run the first migration

Normal path, through the deploy workflow (it builds all four images, pushes them, runs `pnpm db:migrate` as a one-off ECS task, then rolls the services):

```sh
gh workflow run deploy.yml -f environment=dev
gh run watch
```

- [ ] The `build`, `migrate` and `roll` jobs are green. If `migrate` fails, read the log group `/ecs/dev-migrate` and fix it before anything else. The services were not touched.
- [ ] The deploy workflow also runs on every successful CI run for a push to `main`, for `dev` only.

Manual path, if you need to push once from your machine (for example before the OIDC role works). Use the same tag the workflow would use:

```sh
AWS_REGION=us-east-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com"
TAG=$(git rev-parse HEAD)
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY"
docker build -f packages/db/Dockerfile -t "$REGISTRY/agilesaas/migrate:$TAG" . && docker push "$REGISTRY/agilesaas/migrate:$TAG"
docker build -f apps/web/Dockerfile -t "$REGISTRY/agilesaas/web:$TAG" . && docker push "$REGISTRY/agilesaas/web:$TAG"
docker build -f apps/admin/Dockerfile -t "$REGISTRY/agilesaas/admin:$TAG" . && docker push "$REGISTRY/agilesaas/admin:$TAG"
docker build -f apps/mcp-server/Dockerfile -t "$REGISTRY/agilesaas/mcp:$TAG" . && docker push "$REGISTRY/agilesaas/mcp:$TAG"
```

Then re-run `deploy.yml`, or set `image_tag` in `terraform.tfvars` and apply.

- [ ] The CI job `docker-build` builds the four images on every pull request without pushing. Check that it is green first. It is also the first time the Dockerfiles run anywhere.

## 6. First deploy checks

```sh
curl -fsS https://WEB_DOMAIN/api/health
curl -fsS https://ADMIN_DOMAIN/api/health
curl -fsS https://MCP_DOMAIN/healthz
curl -fsS https://MCP_DOMAIN/readyz
aws ecs describe-services --cluster agilesaas-dev --services web admin mcp \
  --query 'services[].[serviceName,runningCount,desiredCount,deployments[0].rolloutState]' --output table
aws logs tail /ecs/dev-web --since 15m --filter-pattern '{ $.level = "error" || $.level = "fatal" }'
```

- [ ] All four health calls return 200 (`/readyz` checks the database).
- [ ] Every service shows `runningCount == desiredCount` and `COMPLETED`.
- [ ] No `error` or `fatal` lines in the three log groups (`/ecs/dev-web`, `/ecs/dev-admin`, `/ecs/dev-mcp`).
- [ ] Response headers on the web and admin domains include `strict-transport-security` and `content-security-policy` (`curl -sI https://WEB_DOMAIN/`).
- [ ] With the first migration in place, confirm the app role is not the owner. From a bastion or a one-off task: `select current_user, usesuper from pg_user where usename = current_user;` run with the `DATABASE_URL` secret. `usesuper` must be false.

## 7. SES or SMTP verification

Mail must work before anyone can verify an account. Pick the provider you set in step 0.

SES:

```sh
aws sesv2 create-email-identity --email-identity example.com
aws sesv2 get-email-identity --email-identity example.com \
  --query '{verified:VerifiedForSendingStatus,dkim:DkimAttributes.Status}'
```

- [ ] Add the three DKIM CNAME records that `create-email-identity` returns to your DNS, then wait for `verified: true` and `dkim: SUCCESS`.
- [ ] New SES accounts are in the sandbox and can only send to verified addresses. Request production access in the SES console (Account dashboard) before inviting real users. Until then verify each recipient with `aws sesv2 create-email-identity --email-identity user@example.com`.
- [ ] `mail_from` is an address on the verified domain, and `ses_identity_arn` points at that identity. The web task role allows `ses:SendEmail` on that ARN when the From address is `mail_from`. While the account is in the SES sandbox, SES also checks the recipient identity, and the policy does not cover recipient ARNs. Either request production access first or add the recipient identity ARNs to the policy for the test.

SMTP: store `SMTP_URL` with `aws secretsmanager put-secret-value --secret-id agilesaas/dev/SMTP_URL --secret-string ...` (use `read -rs`, as in step 4). It looks like `smtps://USER:PASSWORD@host:465`. URL-encode special characters in the password.

- [ ] Sign up on the web app with an address you own. The verification email arrives within a minute and the link opens the web app and signs you in. Check spam. If it does not arrive: `aws logs tail /ecs/dev-web --since 10m`.
- [ ] Send the contact form from `/contact` and confirm `CONTACT_TO_EMAIL` receives it.

## 8. First admin and MFA enrollment

Follow [runbook-first-admin.md](runbook-first-admin.md). In short:

1. Sign up on the web app with the admin address and verify the email (step 7).
2. Confirm the address is in `admin_emails` in `terraform.tfvars` and applied.
3. Run the bootstrap against the real database. It needs network access to RDS, so run it as a one-off ECS task or from a host inside the VPC. Start with the dry run (no `--yes`), read the account id, name and creation time, then add `--yes`:

   ```sh
   DATABASE_URL=... ADMIN_EMAILS=you@example.com pnpm bootstrap-admin you@example.com
   DATABASE_URL=... ADMIN_EMAILS=you@example.com pnpm bootstrap-admin you@example.com --yes --operator YOUR_NAME
   ```

   Use the `DATABASE_URL` secret value, not the migration owner URL. Do not paste it into shared places.

4. Sign in at `https://ADMIN_DOMAIN/sign-in`. You are sent to `/mfa-required`. Open `/security/mfa`, enter your password, scan the QR code, save the backup codes somewhere offline, enter a code, and choose Continue to console.
5. Sign out and sign in again. Enter an authenticator code. Then test the backup path once: sign out, sign in, choose "Use a backup code instead" and enter one saved code. Each code works once. Cross it off your list.

- [ ] Admin overview loads. The audit log page shows your `admin.view` entries.
- [ ] A second, non-admin account is refused at the admin app (it lands on `/access-denied`).

## 9. Bedrock access

```sh
aws bedrock list-foundation-models --region us-east-1 \
  --query "modelSummaries[?contains(modelId,'claude')].modelId"
```

- [ ] In the Bedrock console, open Model access in the region you deploy to and request access to the model in `ai_model` (default `anthropic.claude-3-5-sonnet-20240620-v1:0`). Approval can take minutes. Some newer models need an inference profile id instead of a plain model id: if the call fails with a validation error, set `ai_model` to the profile id and apply.
- [ ] The task role already allows `bedrock:InvokeModel` and `InvokeModelWithResponseStream`. A model-access error is an account setting, not IAM.
- [ ] `FEATURE_AI=true` and `AI_PROVIDER=bedrock` are set (step 0).
- [ ] Sign in to the web app, open Dashboard, AI chat, send a message and confirm a streamed reply. On failure, `aws logs tail /ecs/dev-web --since 5m`. The daily chat quota is refunded when the stream fails.

## 10. Razorpay keys and webhook

- [ ] In the Razorpay dashboard create API keys for the mode you are testing (test first). Put the key id in `RAZORPAY_KEY_ID` and the secret in Secrets Manager (step 4). Set `FEATURE_PAYMENTS=true`.
- [ ] Add a webhook in Settings, Webhooks: URL `https://WEB_DOMAIN/api/payments/webhook`, a secret you generate (the same value you stored as `RAZORPAY_WEBHOOK_SECRET`), and these events: `payment.captured`, `payment.failed`, `subscription.activated`, `subscription.charged`, `subscription.cancelled`, `subscription.halted`.
- [ ] The WAF rate limit on that path is `waf_webhook_rate_limit_per_5min` (default 500 per IP per 5 minutes). Razorpay sends from a small set of IPs, so raise it if you expect bursts.
- [ ] Use the Razorpay "Send test webhook" button. The dashboard shows 200. A 400 means the signature secret differs from the stored one.
- [ ] Run a test-mode checkout from Dashboard, Billing with a Razorpay test card. Confirm the payment row and the organization's subscription become active, and that re-sending the same webhook from the Razorpay dashboard does not create a second effect.
- [ ] Switch to live keys only after the whole test-mode flow works. Repeat the webhook setup for live mode, since Razorpay keeps separate webhooks.

## 11. Composio

- [ ] Create a Composio project and an API key. Store it as `COMPOSIO_API_KEY` (step 4).
- [ ] In Composio, create an auth config for each app you want to offer (for example GitHub or Gmail), using Composio managed OAuth or your own OAuth app.
- [ ] Sign in to the web app, open Dashboard, Connections, connect an app and complete the consent screen. The connection appears in the list.
- [ ] The client targets Composio REST v3.1 and was written from the docs only. If a call fails, compare the request and response in `packages/integrations/src/composio.ts` with the current docs before assuming your account is wrong.

## 12. Redis rate limiting

Terraform sets `RATE_LIMIT_STORE=redis` and `REDIS_URL` from the Redis module (TLS on).

- [ ] From the web logs, confirm no Redis connection errors after the first deploy: `aws logs tail /ecs/dev-web --since 15m --filter-pattern 'redis'`.
- [ ] Trigger a limit. For example send more than the contact form limit from one address:

  ```sh
  for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code}\n" -X POST https://WEB_DOMAIN/api/contact -H 'content-type: application/json' -d '{}'; done | sort | uniq -c
  ```

  You should see `429` once the limit is reached. Counts survive a task restart and are shared across tasks only when Redis is in use.

- [ ] `TRUSTED_PROXY_HOPS` matches your path: 1 behind the ALB only, 2 with CloudFront. A wrong value lets clients spoof their IP for rate limits and the admin IP allowlist.

## 13. Alarm email and a test alarm

- [ ] `alarm_email` is set in `terraform.tfvars` and applied. AWS sends a "AWS Notification - Subscription Confirmation" email to that address. Open it and choose Confirm subscription. Until you do, no alarm email arrives.

  ```sh
  TOPIC=$(aws sns list-topics --query "Topics[?contains(TopicArn,'agilesaas-dev-alarms')].TopicArn" --output text)
  aws sns list-subscriptions-by-topic --topic-arn "$TOPIC" \
    --query 'Subscriptions[].[Endpoint,SubscriptionArn]' --output table
  ```

  `SubscriptionArn` shows `PendingConfirmation` until you confirm.

- [ ] Force an alarm to prove delivery, then put it back:

  ```sh
  ALARM=agilesaas-dev-web-cpu-high
  aws cloudwatch set-alarm-state --alarm-name "$ALARM" --state-value ALARM --state-reason "launch checklist test"
  ```

  The email arrives within a minute. The alarm returns to OK on its next evaluation. If it does not arrive, check the subscription status above and your spam folder.

- [ ] Open the CloudWatch dashboards `agilesaas-dev-web`, `-admin`, `-mcp` and `-platform` and check they show data after some traffic. See [monitoring.md](monitoring.md) for thresholds and runbooks. Tune them after a week of real traffic.
- [ ] X-Ray: after some requests, search for a `trace_id` from a log line (see monitoring.md, Traces).

## 14. Workflow results to read

These run on GitHub, not in the sandbox. Open the Actions tab and read each result once.

- [ ] CI (`ci.yml`): `ci` (lint, typecheck, test, build, audit policy, `pnpm audit`), `docker-build` (four images, nothing pushed) and `secrets-scan`.
- [ ] Smoke (`smoke.yml`): the database and ERP suites against a real Postgres 17 container. This is the first run on real Postgres.
- [ ] E2E (`e2e.yml`): Playwright against both apps, a Postgres container and an SMTP sink. On failure the run uploads `playwright-report` and `test-results` (traces and screenshots) as an artifact. Download it from the run page. Run it locally with a Postgres you own:

  ```sh
  export DATABASE_URL=postgres://USER:PASSWORD@127.0.0.1:5432/DB
  pnpm db:migrate
  pnpm --filter @agilesaas/e2e install:browser
  pnpm --filter @agilesaas/e2e test:e2e
  ```

  The suite creates users with generated addresses and deletes and recreates `admin-e2e@example.test`. Use a throwaway database, never one with real data.

- [ ] Deploy (`deploy.yml`): green for `dev` before you run it for `prod`.

## 15. Before production traffic

- [ ] `certificate_arn` is set and the ALB serves HTTPS. `admin_allowed_cidrs` or `admin_ip_allowlist` limits the admin app to your network.
- [ ] `db_multi_az = true` and `db_deletion_protection = true` in the `prod` tfvars.
- [ ] A database restore was tried once from a snapshot into a scratch instance.
- [ ] `pnpm audit` and the ignore list review date in [status.md](status.md) are current.
- [ ] The "Not verified against live services" list in [status.md](status.md) is empty, or each remaining item has an owner and a date.
