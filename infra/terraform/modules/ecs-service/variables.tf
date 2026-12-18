variable "name" {
  description = "Service name, for example web. Used in resource names."
  type        = string
}

variable "env_name" {
  description = "Environment name, for example dev or prod."
  type        = string
}

variable "cluster_arn" {
  type = string
}

variable "cluster_name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "alb_listener_arn" {
  type = string
}

variable "alb_security_group_id" {
  type = string
}

variable "image" {
  description = "Full image reference including tag."
  type        = string
}

variable "container_port" {
  type = number
}

variable "health_check_path" {
  type    = string
  default = "/api/health"
}

variable "host_headers" {
  description = "Host names routed to this service by the ALB listener rule."
  type        = list(string)
}

variable "listener_rule_priority" {
  description = "Unique priority per service on the listener."
  type        = number
}

variable "allowed_source_cidrs" {
  description = "Optional source IP restriction at the listener rule (for example the admin app). Empty means no restriction."
  type        = list(string)
  default     = []
}

variable "cpu" {
  type    = number
  default = 512
}

variable "memory" {
  type    = number
  default = 1024
}

variable "desired_count" {
  type    = number
  default = 2
}

variable "min_capacity" {
  type    = number
  default = 2
}

variable "max_capacity" {
  type    = number
  default = 6
}

variable "cpu_target_percent" {
  type    = number
  default = 60
}

variable "environment" {
  description = "Plain environment variables."
  type        = map(string)
  default     = {}
}

variable "secret_arns" {
  description = "Map of environment variable name to Secrets Manager secret ARN (whole-string secrets)."
  type        = map(string)
  default     = {}
}

variable "extra_task_policy_json" {
  description = "Optional IAM policy JSON attached to the task role (for example Bedrock invoke)."
  type        = string
  default     = ""
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "use_fargate_spot" {
  description = "Run extra capacity on Fargate Spot. Keep false in prod for the base."
  type        = bool
  default     = false
}

variable "enable_adot" {
  description = "Run the AWS Distro for OpenTelemetry collector as a sidecar. The app sends OTLP to http://localhost:4318 and the collector forwards traces to X-Ray."
  type        = bool
  default     = false
}

variable "adot_image" {
  description = "ADOT collector image. Pin a tag you have tested, and mirror it into ECR if you do not want a runtime dependency on public.ecr.aws."
  type        = string
  default     = "public.ecr.aws/aws-observability/aws-otel-collector:v0.51.0"
}

variable "tags" {
  type    = map(string)
  default = {}
}
