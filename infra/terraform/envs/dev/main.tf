locals {
  name = "${var.project}-${var.environment}"
  tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  scheme = var.certificate_arn == "" ? "http" : "https"

  # One entry per application. To add a SaaS, copy an entry here, add its ECR repo,
  # and add a module "svc_<name>" block below (see docs/new-saas.md).
  apps = {
    web = {
      port        = 3000
      health_path = "/api/health"
      host        = var.web_domain
      priority    = 100
    }
    admin = {
      port        = 3001
      health_path = "/api/health"
      host        = var.admin_domain
      priority    = 110
    }
    mcp = {
      port        = 3100
      health_path = "/healthz"
      host        = var.mcp_domain
      priority    = 120
    }
  }

  # Secrets whose values you set with `aws secretsmanager put-secret-value` after the first apply.
  # SMTP_URL holds a password, so it exists only when mail_provider is smtp.
  external_secret_names = concat([
    "BETTER_AUTH_SECRET",
    "ADMIN_AUTH_SECRET",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "COMPOSIO_API_KEY",
    "POSTHOG_KEY",
    "GOOGLE_CLIENT_SECRET",
    "GITHUB_CLIENT_SECRET",
  ], local.use_smtp ? ["SMTP_URL"] : [])

  use_ses  = var.mail_provider == "ses"
  use_smtp = var.mail_provider == "smtp"

  # Every service validates the same schema (packages/config), so the flags go to all of them and the
  # admin feature-flags page shows the real state. RAZORPAY_KEY_ID is public and goes with them.
  feature_env = {
    FEATURE_SOCIAL_LOGIN  = tostring(var.features.social_login)
    FEATURE_ORGANIZATIONS = tostring(var.features.organizations)
    FEATURE_MFA           = tostring(var.features.mfa)
    FEATURE_PASSKEY       = tostring(var.features.passkey)
    FEATURE_MCP           = tostring(var.features.mcp)
    FEATURE_PAYMENTS      = tostring(var.features.payments)
    FEATURE_AI            = tostring(var.features.ai)
  }

  common_env = merge(local.feature_env, var.razorpay_key_id == "" ? {} : { RAZORPAY_KEY_ID = var.razorpay_key_id }, {
    NODE_ENV         = "production"
    LOG_LEVEL        = "info"
    AWS_REGION       = var.region
    AI_PROVIDER      = "bedrock"
    AI_MODEL         = var.ai_model
    RATE_LIMIT_STORE = "redis"
    REDIS_URL        = module.redis.redis_url
  })

  # Only the web app sends mail.
  mail_env = {
    MAIL_PROVIDER    = var.mail_provider
    MAIL_FROM        = var.mail_from
    CONTACT_TO_EMAIL = var.contact_to_email
  }

  bedrock_statements = [{
    Effect   = "Allow"
    Action   = ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"]
    Resource = "*"
  }]

  # SES: one identity, and only when the From address is exactly MAIL_FROM. SES also checks the
  # recipient identities while the account is in the SES sandbox, see docs/launch-checklist.md section 7.
  ses_statements = local.use_ses ? [{
    Effect    = "Allow"
    Action    = ["ses:SendEmail"]
    Resource  = var.ses_identity_arn
    Condition = { StringEquals = { "ses:FromAddress" = var.mail_from } }
  }] : []

  bedrock_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = local.bedrock_statements
  })

  web_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = concat(local.bedrock_statements, local.ses_statements)
  })

  # RAZORPAY_KEY_SECRET is validated wherever FEATURE_PAYMENTS is true, so admin and mcp get it only then.
  payments_secret = var.features.payments ? { RAZORPAY_KEY_SECRET = module.secrets.arns["RAZORPAY_KEY_SECRET"] } : {}

  # Secrets every service receives. ARNs are resolved from the secrets module.
  common_secrets = {
    DATABASE_URL         = module.secrets.arns["DATABASE_URL"]
    BETTER_AUTH_SECRET   = module.secrets.arns["BETTER_AUTH_SECRET"]
    COMPOSIO_API_KEY     = module.secrets.arns["COMPOSIO_API_KEY"]
    RAZORPAY_KEY_SECRET  = module.secrets.arns["RAZORPAY_KEY_SECRET"]
    GOOGLE_CLIENT_SECRET = module.secrets.arns["GOOGLE_CLIENT_SECRET"]
    GITHUB_CLIENT_SECRET = module.secrets.arns["GITHUB_CLIENT_SECRET"]
  }
}

# Fails `terraform plan` on a production configuration the apps would refuse to start with.
resource "terraform_data" "config_checks" {
  lifecycle {
    precondition {
      condition     = var.mail_from != "" && var.contact_to_email != ""
      error_message = "mail_from and contact_to_email are required. The web app refuses MAIL_PROVIDER=console in production."
    }
    precondition {
      condition     = !local.use_ses || can(regex("^arn:aws[a-z-]*:ses:${var.region}:[0-9]{12}:identity/.+$", var.ses_identity_arn))
      error_message = "mail_provider ses requires ses_identity_arn, an SES identity ARN in region ${var.region} (SES sends from the service region)."
    }
    precondition {
      condition     = !var.features.payments || var.razorpay_key_id != ""
      error_message = "features.payments requires razorpay_key_id (the apps refuse FEATURE_PAYMENTS without it)."
    }
  }
}

module "network" {
  source             = "../../modules/network"
  name               = local.name
  cidr               = var.vpc_cidr
  single_nat_gateway = var.single_nat_gateway
}

# One repository per app plus "migrate", the image of the one-off migration task.
module "ecr" {
  source   = "../../modules/ecr"
  for_each = toset(concat(keys(local.apps), ["migrate"]))
  name     = "${var.project}/${each.key}"
}

module "cluster" {
  source = "../../modules/ecs-cluster"
  name   = local.name
}

module "alb" {
  source              = "../../modules/alb"
  name                = local.name
  vpc_id              = module.network.vpc_id
  public_subnet_ids   = module.network.public_subnet_ids
  certificate_arn     = var.certificate_arn
  deletion_protection = var.environment == "prod"
}

module "waf" {
  source       = "../../modules/waf"
  name         = local.name
  resource_arn = module.alb.arn

  webhook_rate_limit_per_5min = var.waf_webhook_rate_limit_per_5min
}

module "redis" {
  source                     = "../../modules/redis"
  name                       = local.name
  vpc_id                     = module.network.vpc_id
  subnet_ids                 = module.network.private_subnet_ids
  allowed_security_group_ids = [module.svc_web.security_group_id, module.svc_admin.security_group_id, module.svc_mcp.security_group_id]
  node_type                  = var.redis_node_type
  num_cache_clusters         = var.redis_nodes
}

module "database" {
  source                     = "../../modules/rds-postgres"
  name                       = local.name
  vpc_id                     = module.network.vpc_id
  db_subnet_group_name       = module.network.database_subnet_group_name
  allowed_security_group_ids = [module.svc_web.security_group_id, module.svc_admin.security_group_id, module.svc_mcp.security_group_id, module.migrate.security_group_id]
  instance_class             = var.db_instance_class
  multi_az                   = var.db_multi_az
  create_read_replica        = var.db_read_replica
  deletion_protection        = var.db_deletion_protection
  skip_final_snapshot        = var.environment != "prod"
  backup_retention_days      = var.environment == "prod" ? 14 : 3
}

module "secrets" {
  source       = "../../modules/secrets"
  prefix       = "${var.project}/${var.environment}"
  secret_names = toset(local.external_secret_names)
  # DATABASE_URL is the non-owner app role. MIGRATION_DATABASE_URL and APP_DB_PASSWORD are for the
  # migration job only and are not passed to any service.
  managed_secret_names = toset(["DATABASE_URL", "MIGRATION_DATABASE_URL", "APP_DB_PASSWORD"])
  managed_secret_values = {
    DATABASE_URL           = module.database.app_database_url
    MIGRATION_DATABASE_URL = module.database.database_url
    APP_DB_PASSWORD        = module.database.app_password
  }
  recovery_window_days = var.environment == "prod" ? 30 : 0
}

module "svc_web" {
  source                 = "../../modules/ecs-service"
  name                   = "web"
  env_name               = var.environment
  cluster_arn            = module.cluster.cluster_arn
  cluster_name           = module.cluster.cluster_name
  vpc_id                 = module.network.vpc_id
  private_subnet_ids     = module.network.private_subnet_ids
  alb_listener_arn       = module.alb.listener_arn
  alb_security_group_id  = module.alb.security_group_id
  image                  = "${module.ecr["web"].repository_url}:${var.image_tag}"
  container_port         = local.apps.web.port
  health_check_path      = local.apps.web.health_path
  host_headers           = [local.apps.web.host]
  listener_rule_priority = local.apps.web.priority
  min_capacity           = var.service_min_count
  max_capacity           = var.service_max_count
  desired_count          = var.service_min_count
  log_retention_days     = var.log_retention_days
  enable_adot            = var.enable_tracing
  extra_task_policy_json = local.web_policy
  environment = merge(local.common_env, local.mail_env, {
    APP_URL              = "${local.scheme}://${local.apps.web.host}"
    BETTER_AUTH_URL      = "${local.scheme}://${local.apps.web.host}"
    NEXT_PUBLIC_SITE_URL = "${local.scheme}://${local.apps.web.host}"
    SERVICE_NAME         = "web"
    # CloudFront and the ALB each append one X-Forwarded-For entry. Admin and MCP sit behind the ALB only.
    TRUSTED_PROXY_HOPS = var.enable_cloudfront ? "2" : "1"
  })
  secret_arns = merge(local.common_secrets, {
    RAZORPAY_WEBHOOK_SECRET = module.secrets.arns["RAZORPAY_WEBHOOK_SECRET"]
  }, local.use_smtp ? { SMTP_URL = module.secrets.arns["SMTP_URL"] } : {})
}

module "svc_admin" {
  source                 = "../../modules/ecs-service"
  name                   = "admin"
  env_name               = var.environment
  cluster_arn            = module.cluster.cluster_arn
  cluster_name           = module.cluster.cluster_name
  vpc_id                 = module.network.vpc_id
  private_subnet_ids     = module.network.private_subnet_ids
  alb_listener_arn       = module.alb.listener_arn
  alb_security_group_id  = module.alb.security_group_id
  image                  = "${module.ecr["admin"].repository_url}:${var.image_tag}"
  container_port         = local.apps.admin.port
  health_check_path      = local.apps.admin.health_path
  host_headers           = [local.apps.admin.host]
  listener_rule_priority = local.apps.admin.priority
  allowed_source_cidrs   = var.admin_allowed_cidrs
  cpu                    = 256
  memory                 = 512
  min_capacity           = 1
  max_capacity           = 2
  desired_count          = 1
  log_retention_days     = var.log_retention_days
  enable_adot            = var.enable_tracing
  environment = merge(local.common_env, {
    ADMIN_URL          = "${local.scheme}://${local.apps.admin.host}"
    ADMIN_EMAILS       = join(",", var.admin_emails)
    ADMIN_IP_ALLOWLIST = join(",", var.admin_ip_allowlist)
    ADMIN_REQUIRE_MFA  = tostring(var.admin_require_mfa)
    SERVICE_NAME       = "admin"
    TRUSTED_PROXY_HOPS = "1"
  })
  secret_arns = merge({
    DATABASE_URL      = module.secrets.arns["DATABASE_URL"]
    ADMIN_AUTH_SECRET = module.secrets.arns["ADMIN_AUTH_SECRET"]
  }, local.payments_secret)
}

module "svc_mcp" {
  source                 = "../../modules/ecs-service"
  name                   = "mcp"
  env_name               = var.environment
  cluster_arn            = module.cluster.cluster_arn
  cluster_name           = module.cluster.cluster_name
  vpc_id                 = module.network.vpc_id
  private_subnet_ids     = module.network.private_subnet_ids
  alb_listener_arn       = module.alb.listener_arn
  alb_security_group_id  = module.alb.security_group_id
  image                  = "${module.ecr["mcp"].repository_url}:${var.image_tag}"
  container_port         = local.apps.mcp.port
  health_check_path      = local.apps.mcp.health_path
  host_headers           = [local.apps.mcp.host]
  listener_rule_priority = local.apps.mcp.priority
  cpu                    = 256
  memory                 = 512
  min_capacity           = var.service_min_count
  max_capacity           = var.service_max_count
  desired_count          = var.service_min_count
  log_retention_days     = var.log_retention_days
  enable_adot            = var.enable_tracing
  extra_task_policy_json = local.bedrock_policy
  environment = merge(local.common_env, {
    MCP_PORT           = tostring(local.apps.mcp.port)
    APP_URL            = "${local.scheme}://${local.apps.mcp.host}"
    BETTER_AUTH_URL    = "${local.scheme}://${local.apps.mcp.host}"
    SERVICE_NAME       = "mcp-server"
    TRUSTED_PROXY_HOPS = "1"
  })
  secret_arns = merge({
    DATABASE_URL       = module.secrets.arns["DATABASE_URL"]
    BETTER_AUTH_SECRET = module.secrets.arns["BETTER_AUTH_SECRET"]
  }, local.payments_secret)
}

# One-off migration task. The deploy workflow runs it before it rolls any service. See docs/monitoring.md
# and .github/workflows/deploy.yml.
module "migrate" {
  source             = "../../modules/migration-task"
  name               = "${var.environment}-migrate"
  vpc_id             = module.network.vpc_id
  image              = "${module.ecr["migrate"].repository_url}:${var.image_tag}"
  log_retention_days = var.log_retention_days
  environment = {
    NODE_ENV    = "production"
    APP_DB_ROLE = module.database.app_username
  }
  secret_arns = {
    MIGRATION_DATABASE_URL = module.secrets.arns["MIGRATION_DATABASE_URL"]
    APP_DB_PASSWORD        = module.secrets.arns["APP_DB_PASSWORD"]
  }
}

module "monitoring" {
  source                 = "../../modules/monitoring"
  name                   = local.name
  alarm_email            = var.alarm_email
  cluster_name           = module.cluster.cluster_name
  alb_arn_suffix         = module.alb.arn_suffix
  db_instance_identifier = module.database.identifier
  db_replica_identifiers = module.database.replica_identifiers
  redis_node_ids         = module.redis.node_ids
  waf_web_acl_name       = module.waf.web_acl_name
  services = {
    web = {
      service_name            = module.svc_web.service_name
      target_group_arn_suffix = module.svc_web.target_group_arn_suffix
      log_group_name          = module.svc_web.log_group_name
    }
    admin = {
      service_name            = module.svc_admin.service_name
      target_group_arn_suffix = module.svc_admin.target_group_arn_suffix
      log_group_name          = module.svc_admin.log_group_name
    }
    mcp = {
      service_name            = module.svc_mcp.service_name
      target_group_arn_suffix = module.svc_mcp.target_group_arn_suffix
      log_group_name          = module.svc_mcp.log_group_name
    }
  }
}

# Optional CDN in front of the web app.
module "waf_cloudfront" {
  count     = var.enable_cloudfront ? 1 : 0
  source    = "../../modules/waf"
  providers = { aws = aws.us_east_1 }
  name      = "${local.name}-cf"
  scope     = "CLOUDFRONT"
}

# One alarm per CloudFront web ACL, in us-east-1 where its metrics are published.
module "monitoring_cloudfront" {
  count        = var.enable_cloudfront ? 1 : 0
  source       = "../../modules/monitoring-cloudfront"
  providers    = { aws = aws.us_east_1 }
  name         = local.name
  web_acl_name = module.waf_cloudfront[0].web_acl_name
  alarm_email  = var.alarm_email
}

module "cloudfront" {
  count                  = var.enable_cloudfront ? 1 : 0
  source                 = "../../modules/cloudfront"
  name                   = local.name
  origin_domain_name     = module.alb.dns_name
  origin_protocol_policy = var.certificate_arn == "" ? "http-only" : "https-only"
  aliases                = var.cloudfront_certificate_arn == "" ? [] : [var.web_domain]
  certificate_arn        = var.cloudfront_certificate_arn
  web_acl_arn            = module.waf_cloudfront[0].web_acl_arn
}

# Fails plan and apply if a replica has no ReplicaLag alarm or the CloudFront ACL has no alarm.
# A check block would only warn, so this uses preconditions.
resource "terraform_data" "monitoring_coverage" {
  lifecycle {
    precondition {
      condition     = toset(module.database.replica_identifiers) == toset(keys(module.monitoring.replica_lag_alarm_names))
      error_message = "Every read replica needs a ReplicaLag alarm. Pass module.database.replica_identifiers to module.monitoring."
    }
    precondition {
      condition     = length(module.waf_cloudfront) == length(module.monitoring_cloudfront)
      error_message = "The CloudFront web ACL needs its blocked-requests alarm. Add it to module.monitoring_cloudfront."
    }
  }
}
