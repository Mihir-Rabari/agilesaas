variable "region" {
  type    = string
  default = "us-east-1"
}

variable "project" {
  type    = string
  default = "agilesaas"
}

variable "environment" {
  description = "dev or prod. Used in names and tags."
  type        = string
}

variable "vpc_cidr" {
  type    = string
  default = "10.0.0.0/16"
}

variable "single_nat_gateway" {
  type    = bool
  default = true
}

variable "image_tag" {
  description = "Image tag deployed by Terraform. CI deploys new tags directly to ECS afterwards."
  type        = string
  default     = "bootstrap"
}

variable "certificate_arn" {
  description = "ACM certificate ARN (regional) for the ALB. Empty serves HTTP only."
  type        = string
  default     = ""
}

variable "web_domain" {
  description = "Host name for apps/web. Use the ALB DNS name or any placeholder in dev."
  type        = string
}

variable "admin_domain" {
  type = string
}

variable "mcp_domain" {
  type = string
}

variable "admin_allowed_cidrs" {
  description = "Source CIDRs allowed to reach the admin app at the ALB. Empty means open (app-level IP allowlist still applies)."
  type        = list(string)
  default     = []
}

variable "admin_emails" {
  description = "Emails allowed to use the admin app. Empty denies everyone. The account must also have a verified email."
  type        = list(string)
  default     = []
}

variable "admin_ip_allowlist" {
  description = "IPs or IPv4 CIDRs the admin app accepts (checked on the ALB-appended X-Forwarded-For entry). Empty disables the app-level check."
  type        = list(string)
  default     = []
}

variable "admin_require_mfa" {
  description = "Require two-factor for admin users."
  type        = bool
  default     = true
}

variable "waf_webhook_rate_limit_per_5min" {
  description = "Requests per 5 minutes per IP to /api/payments/webhook before the WAF blocks."
  type        = number
  default     = 500
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_multi_az" {
  type    = bool
  default = false
}

variable "db_deletion_protection" {
  type    = bool
  default = false
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "redis_nodes" {
  type    = number
  default = 1
}

variable "service_min_count" {
  type    = number
  default = 1
}

variable "service_max_count" {
  type    = number
  default = 3
}

variable "enable_cloudfront" {
  type    = bool
  default = false
}

variable "cloudfront_certificate_arn" {
  description = "ACM certificate in us-east-1 for CloudFront aliases."
  type        = string
  default     = ""
}

variable "enable_tracing" {
  description = "Run the ADOT collector sidecar in every service and send traces to X-Ray."
  type        = bool
  default     = true
}

variable "alarm_email" {
  type    = string
  default = ""
}

variable "ai_model" {
  type    = string
  default = "anthropic.claude-3-5-sonnet-20240620-v1:0"
}

variable "log_retention_days" {
  type    = number
  default = 30
}
