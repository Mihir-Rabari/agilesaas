data "aws_region" "current" {}

locals {
  region  = data.aws_region.current.region
  topic   = aws_sns_topic.alarms.arn
  has_waf = var.waf_web_acl_name != ""
  has_lag = length(var.db_replica_identifiers) > 0
}

resource "aws_sns_topic" "alarms" {
  name = "${var.name}-alarms"
  tags = var.tags
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alarm_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

# ---------------------------------------------------------------------------------------------
# Per service: ECS
# ---------------------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "service_cpu" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-cpu-high"
  alarm_description   = "ECS service ${each.key} average CPU above ${var.cpu_alarm_percent}%. Runbook: docs/monitoring.md#ecs-cpu-high"
  namespace           = "AWS/ECS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.cpu_alarm_percent
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    ClusterName = var.cluster_name
    ServiceName = each.value.service_name
  }
  alarm_actions = [local.topic]
  ok_actions    = [local.topic]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "service_memory" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-memory-high"
  alarm_description   = "ECS service ${each.key} average memory above ${var.memory_alarm_percent}%. Runbook: docs/monitoring.md#ecs-memory-high"
  namespace           = "AWS/ECS"
  metric_name         = "MemoryUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.memory_alarm_percent
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    ClusterName = var.cluster_name
    ServiceName = each.value.service_name
  }
  alarm_actions = [local.topic]
  ok_actions    = [local.topic]
  tags          = var.tags
}

# ---------------------------------------------------------------------------------------------
# Per service: ALB target group
# ---------------------------------------------------------------------------------------------

# 5xx answers from the targets as a share of requests, ignoring quiet periods.
resource "aws_cloudwatch_metric_alarm" "service_5xx_rate" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-5xx-rate"
  alarm_description   = "More than ${var.alb_5xx_rate_percent}% of ${each.key} requests got a 5xx from the target. Runbook: docs/monitoring.md#alb-5xx-rate"
  comparison_operator = "GreaterThanThreshold"
  threshold           = var.alb_5xx_rate_percent
  evaluation_periods  = 2
  datapoints_to_alarm = 2
  treat_missing_data  = "notBreaching"
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags

  metric_query {
    id          = "rate"
    expression  = "IF(requests >= ${var.alb_5xx_min_requests}, 100 * FILL(errors, 0) / requests, 0)"
    label       = "5xx rate (%)"
    return_data = true
  }

  metric_query {
    id = "errors"
    metric {
      namespace   = "AWS/ApplicationELB"
      metric_name = "HTTPCode_Target_5XX_Count"
      period      = 300
      stat        = "Sum"
      dimensions = {
        LoadBalancer = var.alb_arn_suffix
        TargetGroup  = each.value.target_group_arn_suffix
      }
    }
  }

  metric_query {
    id = "requests"
    metric {
      namespace   = "AWS/ApplicationELB"
      metric_name = "RequestCount"
      period      = 300
      stat        = "Sum"
      dimensions = {
        LoadBalancer = var.alb_arn_suffix
        TargetGroup  = each.value.target_group_arn_suffix
      }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "service_response_p95" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-response-time-p95"
  alarm_description   = "${each.key} p95 target response time above ${var.response_time_p95_seconds}s. Runbook: docs/monitoring.md#alb-response-time"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 3
  datapoints_to_alarm = 3
  threshold           = var.response_time_p95_seconds
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = each.value.target_group_arn_suffix
  }
  alarm_actions = [local.topic]
  ok_actions    = [local.topic]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "service_response_p99" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-response-time-p99"
  alarm_description   = "${each.key} p99 target response time above ${var.response_time_p99_seconds}s. Runbook: docs/monitoring.md#alb-response-time"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  extended_statistic  = "p99"
  period              = 300
  evaluation_periods  = 3
  datapoints_to_alarm = 3
  threshold           = var.response_time_p99_seconds
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = each.value.target_group_arn_suffix
  }
  alarm_actions = [local.topic]
  ok_actions    = [local.topic]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "unhealthy_hosts" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-unhealthy-hosts"
  alarm_description   = "${each.key} has a target failing its health check. Runbook: docs/monitoring.md#alb-unhealthy-hosts"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "UnHealthyHostCount"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = each.value.target_group_arn_suffix
  }
  alarm_actions = [local.topic]
  ok_actions    = [local.topic]
  tags          = var.tags
}

# ALB generated 5xx (502, 503, 504) are not counted in the target metrics above.
resource "aws_cloudwatch_metric_alarm" "alb_5xx" {
  alarm_name          = "${var.name}-alb-5xx"
  alarm_description   = "The load balancer itself returned 5xx (no healthy target, timeouts). Runbook: docs/monitoring.md#alb-5xx-rate"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_ELB_5XX_Count"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { LoadBalancer = var.alb_arn_suffix }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

# ---------------------------------------------------------------------------------------------
# Per service: error-level logs (pino writes JSON with level "error" or "fatal")
# ---------------------------------------------------------------------------------------------

resource "aws_cloudwatch_log_metric_filter" "errors" {
  for_each       = var.services
  name           = "${var.name}-${each.key}-error-logs"
  log_group_name = each.value.log_group_name
  pattern        = "{ $.level = \"error\" || $.level = \"fatal\" }"

  metric_transformation {
    name          = "${each.key}-error-logs"
    namespace     = "${var.name}/Logs"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "error_logs" {
  for_each            = var.services
  alarm_name          = "${var.name}-${each.key}-error-logs"
  alarm_description   = "${each.key} wrote more than ${var.error_log_alarm} error or fatal log lines in 5 minutes. Runbook: docs/monitoring.md#error-logs"
  namespace           = "${var.name}/Logs"
  metric_name         = "${each.key}-error-logs"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.error_log_alarm
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags

  depends_on = [aws_cloudwatch_log_metric_filter.errors]
}

# ---------------------------------------------------------------------------------------------
# RDS
# ---------------------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "db_cpu" {
  alarm_name          = "${var.name}-db-cpu-high"
  alarm_description   = "RDS CPU above ${var.db_cpu_alarm_percent}%. Runbook: docs/monitoring.md#rds-cpu-high"
  namespace           = "AWS/RDS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = var.db_cpu_alarm_percent
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { DBInstanceIdentifier = var.db_instance_identifier }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

resource "aws_cloudwatch_metric_alarm" "db_connections" {
  alarm_name          = "${var.name}-db-connections-high"
  alarm_description   = "RDS connections above ${var.db_connections_alarm}. Runbook: docs/monitoring.md#rds-connections-high"
  namespace           = "AWS/RDS"
  metric_name         = "DatabaseConnections"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.db_connections_alarm
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { DBInstanceIdentifier = var.db_instance_identifier }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

resource "aws_cloudwatch_metric_alarm" "db_storage" {
  alarm_name          = "${var.name}-db-free-storage-low"
  alarm_description   = "RDS free storage under ${var.db_free_storage_bytes} bytes. Runbook: docs/monitoring.md#rds-free-storage-low"
  namespace           = "AWS/RDS"
  metric_name         = "FreeStorageSpace"
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.db_free_storage_bytes
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { DBInstanceIdentifier = var.db_instance_identifier }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

resource "aws_cloudwatch_metric_alarm" "db_replica_lag" {
  for_each            = toset(var.db_replica_identifiers)
  alarm_name          = "${var.name}-db-replica-lag-${each.key}"
  alarm_description   = "Replica ${each.key} is more than ${var.db_replica_lag_seconds}s behind. Runbook: docs/monitoring.md#rds-replica-lag"
  namespace           = "AWS/RDS"
  metric_name         = "ReplicaLag"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 5
  datapoints_to_alarm = 5
  threshold           = var.db_replica_lag_seconds
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "breaching"
  dimensions          = { DBInstanceIdentifier = each.key }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

# ---------------------------------------------------------------------------------------------
# Redis (one alarm per node)
# ---------------------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "redis_cpu" {
  for_each            = toset(var.redis_node_ids)
  alarm_name          = "${var.name}-redis-cpu-high-${each.key}"
  alarm_description   = "Redis ${each.key} engine CPU above ${var.redis_cpu_alarm_percent}%. Runbook: docs/monitoring.md#redis-cpu-high"
  namespace           = "AWS/ElastiCache"
  metric_name         = "EngineCPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = var.redis_cpu_alarm_percent
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { CacheClusterId = each.key }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_memory" {
  for_each            = toset(var.redis_node_ids)
  alarm_name          = "${var.name}-redis-memory-high-${each.key}"
  alarm_description   = "Redis ${each.key} memory above ${var.redis_memory_alarm_percent}%. Runbook: docs/monitoring.md#redis-memory-high"
  namespace           = "AWS/ElastiCache"
  metric_name         = "DatabaseMemoryUsagePercentage"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.redis_memory_alarm_percent
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { CacheClusterId = each.key }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_evictions" {
  for_each            = toset(var.redis_node_ids)
  alarm_name          = "${var.name}-redis-evictions-${each.key}"
  alarm_description   = "Redis ${each.key} evicted keys. Runbook: docs/monitoring.md#redis-evictions"
  namespace           = "AWS/ElastiCache"
  metric_name         = "Evictions"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.redis_evictions_alarm
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { CacheClusterId = each.key }
  alarm_actions       = [local.topic]
  ok_actions          = [local.topic]
  tags                = var.tags
}

# ---------------------------------------------------------------------------------------------
# WAF (regional web ACL on the ALB). The CloudFront web ACL publishes to us-east-1 and is not covered.
# ---------------------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "waf_blocked" {
  count               = local.has_waf ? 1 : 0
  alarm_name          = "${var.name}-waf-blocked-spike"
  alarm_description   = "The web ACL blocked more than ${var.waf_blocked_alarm} requests in 5 minutes. Runbook: docs/monitoring.md#waf-blocked-spike"
  namespace           = "AWS/WAFV2"
  metric_name         = "BlockedRequests"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.waf_blocked_alarm
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    WebACL = var.waf_web_acl_name
    Region = local.region
    Rule   = "ALL"
  }
  alarm_actions = [local.topic]
  ok_actions    = [local.topic]
  tags          = var.tags
}

# ---------------------------------------------------------------------------------------------
# Dashboards: one per service, one for the shared platform (ALB, RDS, Redis, WAF)
# ---------------------------------------------------------------------------------------------

resource "aws_cloudwatch_dashboard" "service" {
  for_each       = var.services
  dashboard_name = "${var.name}-${each.key}"
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "metric", x = 0, y = 0, width = 12, height = 6
        properties = {
          title = "${each.key} ECS CPU and memory (%)", region = local.region, view = "timeSeries", stat = "Average", period = 300
          metrics = [
            ["AWS/ECS", "CPUUtilization", "ClusterName", var.cluster_name, "ServiceName", each.value.service_name],
            ["AWS/ECS", "MemoryUtilization", "ClusterName", var.cluster_name, "ServiceName", each.value.service_name],
          ]
        }
      },
      {
        type = "metric", x = 12, y = 0, width = 12, height = 6
        properties = {
          title = "${each.key} requests and target 5xx", region = local.region, view = "timeSeries", stat = "Sum", period = 300
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix, "TargetGroup", each.value.target_group_arn_suffix],
            ["AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", "LoadBalancer", var.alb_arn_suffix, "TargetGroup", each.value.target_group_arn_suffix],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 6, width = 12, height = 6
        properties = {
          title = "${each.key} target response time (s)", region = local.region, view = "timeSeries", period = 300
          metrics = [
            ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", var.alb_arn_suffix, "TargetGroup", each.value.target_group_arn_suffix, { stat = "p95", label = "p95" }],
            ["...", { stat = "p99", label = "p99" }],
          ]
        }
      },
      {
        type = "metric", x = 12, y = 6, width = 12, height = 6
        properties = {
          title = "${each.key} healthy and unhealthy hosts", region = local.region, view = "timeSeries", stat = "Maximum", period = 60
          metrics = [
            ["AWS/ApplicationELB", "HealthyHostCount", "LoadBalancer", var.alb_arn_suffix, "TargetGroup", each.value.target_group_arn_suffix],
            ["AWS/ApplicationELB", "UnHealthyHostCount", "LoadBalancer", var.alb_arn_suffix, "TargetGroup", each.value.target_group_arn_suffix],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 12, width = 12, height = 6
        properties = {
          title   = "${each.key} error-level log lines", region = local.region, view = "timeSeries", stat = "Sum", period = 300
          metrics = [["${var.name}/Logs", "${each.key}-error-logs"]]
        }
      },
      {
        type = "log", x = 12, y = 12, width = 12, height = 6
        properties = {
          title  = "${each.key} recent errors"
          region = local.region
          view   = "table"
          query  = "SOURCE '${each.value.log_group_name}' | fields @timestamp, msg, trace_id | filter level in ['error', 'fatal'] | sort @timestamp desc | limit 20"
        }
      },
    ]
  })
}

resource "aws_cloudwatch_dashboard" "platform" {
  dashboard_name = "${var.name}-platform"
  dashboard_body = jsonencode({
    widgets = concat(
      [
        {
          type = "metric", x = 0, y = 0, width = 12, height = 6
          properties = {
            title = "ALB requests, ALB 5xx and target 5xx", region = local.region, view = "timeSeries", stat = "Sum", period = 300
            metrics = [
              ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix],
              ["AWS/ApplicationELB", "HTTPCode_ELB_5XX_Count", "LoadBalancer", var.alb_arn_suffix],
              ["AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", "LoadBalancer", var.alb_arn_suffix],
            ]
          }
        },
        {
          type = "metric", x = 12, y = 0, width = 12, height = 6
          properties = {
            title   = "RDS CPU (%)", region = local.region, view = "timeSeries", stat = "Average", period = 300
            metrics = [["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", var.db_instance_identifier]]
          }
        },
        {
          type = "metric", x = 0, y = 6, width = 12, height = 6
          properties = {
            title   = "RDS connections", region = local.region, view = "timeSeries", stat = "Maximum", period = 300
            metrics = [["AWS/RDS", "DatabaseConnections", "DBInstanceIdentifier", var.db_instance_identifier]]
          }
        },
        {
          type = "metric", x = 12, y = 6, width = 12, height = 6
          properties = {
            title   = "RDS free storage (bytes)", region = local.region, view = "timeSeries", stat = "Minimum", period = 300
            metrics = [["AWS/RDS", "FreeStorageSpace", "DBInstanceIdentifier", var.db_instance_identifier]]
          }
        },
        {
          type = "metric", x = 12, y = 12, width = 12, height = 6
          properties = {
            title = "Redis engine CPU and memory (%)", region = local.region, view = "timeSeries", stat = "Average", period = 300
            metrics = concat(
              [for n in var.redis_node_ids : ["AWS/ElastiCache", "EngineCPUUtilization", "CacheClusterId", n]],
              [for n in var.redis_node_ids : ["AWS/ElastiCache", "DatabaseMemoryUsagePercentage", "CacheClusterId", n]],
            )
          }
        },
        {
          type = "metric", x = 0, y = 18, width = 12, height = 6
          properties = {
            title   = "Redis evictions", region = local.region, view = "timeSeries", stat = "Sum", period = 300
            metrics = [for n in var.redis_node_ids : ["AWS/ElastiCache", "Evictions", "CacheClusterId", n]]
          }
        },
      ],
      local.has_lag ? [
        {
          type = "metric", x = 0, y = 12, width = 12, height = 6
          properties = {
            title   = "RDS replica lag (s)", region = local.region, view = "timeSeries", stat = "Maximum", period = 60
            metrics = [for r in var.db_replica_identifiers : ["AWS/RDS", "ReplicaLag", "DBInstanceIdentifier", r]]
          }
        }
      ] : [],
      local.has_waf ? [{
        type = "metric", x = 12, y = 18, width = 12, height = 6
        properties = {
          title = "WAF allowed and blocked requests", region = local.region, view = "timeSeries", stat = "Sum", period = 300
          metrics = [
            ["AWS/WAFV2", "AllowedRequests", "WebACL", var.waf_web_acl_name, "Region", local.region, "Rule", "ALL"],
            ["AWS/WAFV2", "BlockedRequests", "WebACL", var.waf_web_acl_name, "Region", local.region, "Rule", "ALL"],
          ]
        }
      }] : [],
    )
  })
}
