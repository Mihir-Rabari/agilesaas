variable "name" {
  type = string
}

variable "alarm_email" {
  description = "Email subscribed to the alarm topic. Empty skips the subscription."
  type        = string
  default     = ""
}

variable "cluster_name" {
  type = string
}

variable "alb_arn_suffix" {
  type = string
}

variable "services" {
  description = "Map of service name to its ECS service name, target group ARN suffix and CloudWatch log group."
  type = map(object({
    service_name            = string
    target_group_arn_suffix = string
    log_group_name          = string
  }))
}

variable "db_instance_identifier" {
  type = string
}

variable "db_replica_identifiers" {
  description = "Read replica instance identifiers. Each gets a ReplicaLag alarm. Multi-AZ standbys do not publish ReplicaLag, so the default is none."
  type        = list(string)
  default     = []
}

variable "redis_node_ids" {
  description = "ElastiCache CacheClusterId of each node, for example [\"app-prod-001\", \"app-prod-002\"]."
  type        = list(string)
  default     = []
}

variable "waf_web_acl_name" {
  description = "Name of the regional web ACL on the ALB. Empty skips the WAF alarm and widget."
  type        = string
  default     = ""
}

# Thresholds. Defaults suit a small production deployment. Tune them against real traffic.

variable "cpu_alarm_percent" {
  description = "ECS service CPU."
  type        = number
  default     = 85
}

variable "memory_alarm_percent" {
  description = "ECS service memory."
  type        = number
  default     = 85
}

variable "alb_5xx_rate_percent" {
  description = "Share of requests answered 5xx by the targets of one service."
  type        = number
  default     = 5
}

variable "alb_5xx_min_requests" {
  description = "Minimum requests per period before the 5xx rate can alarm, so one failed request at night does not page."
  type        = number
  default     = 20
}

variable "response_time_p95_seconds" {
  type    = number
  default = 1
}

variable "response_time_p99_seconds" {
  type    = number
  default = 3
}

variable "db_cpu_alarm_percent" {
  type    = number
  default = 80
}

variable "db_connections_alarm" {
  description = "DatabaseConnections threshold. Postgres max_connections depends on instance memory (about 80 for db.t4g.micro), so set this to about 80% of it."
  type        = number
  default     = 60
}

variable "db_free_storage_bytes" {
  type    = number
  default = 5368709120
}

variable "db_replica_lag_seconds" {
  type    = number
  default = 60
}

variable "redis_cpu_alarm_percent" {
  description = "EngineCPUUtilization. Redis is single threaded, so this is the useful CPU number."
  type        = number
  default     = 80
}

variable "redis_memory_alarm_percent" {
  type    = number
  default = 80
}

variable "redis_evictions_alarm" {
  description = "Evicted keys per 5 minutes. Rate limit counters are evicted first under memory pressure, which silently loosens limits."
  type        = number
  default     = 1
}

variable "waf_blocked_alarm" {
  description = "Requests blocked by the web ACL in 5 minutes."
  type        = number
  default     = 500
}

variable "error_log_alarm" {
  description = "Error or fatal log lines per service in 5 minutes."
  type        = number
  default     = 10
}

variable "tags" {
  type    = map(string)
  default = {}
}
