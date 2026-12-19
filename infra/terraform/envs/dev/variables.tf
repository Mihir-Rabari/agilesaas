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

variable "db_read_replica" {
  description = "Create a read replica of the database. The monitoring module alarms on its ReplicaLag."
  type        = bool
  default     = false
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

variable "mail_provider" {
  description = "Mail transport for the web app. The web app refuses console in production, so only ses and smtp are allowed."
  type        = string
  default     = "ses"
  validation {
    condition     = contains(["ses", "smtp"], var.mail_provider)
    error_message = "mail_provider must be ses or smtp."
  }
}

variable "mail_from" {
  description = "From address for verification and contact mail. Must be on a verified SES identity when mail_provider is ses."
  type        = string
  default     = ""
  validation {
    condition     = var.mail_from == "" || can(regex("^[^@\\s<>]+@[^@\\s<>]+\\.[^@\\s<>]+$", var.mail_from))
    error_message = "mail_from must be a plain address such as noreply@example.com."
  }
}

variable "contact_to_email" {
  description = "Inbox that receives contact form messages."
  type        = string
  default     = ""
  validation {
    condition     = var.contact_to_email == "" || can(regex("^[^@\\s<>]+@[^@\\s<>]+\\.[^@\\s<>]+$", var.contact_to_email))
    error_message = "contact_to_email must be a plain address."
  }
}

variable "ses_identity_arn" {
  description = "ARN of the verified SES identity (domain or address) the web task role may send from. Required when mail_provider is ses."
  type        = string
  default     = ""
  validation {
    condition     = var.ses_identity_arn == "" || can(regex("^arn:aws[a-z-]*:ses:[a-z0-9-]+:[0-9]{12}:identity/.+$", var.ses_identity_arn))
    error_message = "ses_identity_arn must look like arn:aws:ses:REGION:ACCOUNT:identity/example.com."
  }
}

variable "razorpay_key_id" {
  description = "Razorpay key id (public, not a secret). Required when features.payments is true. The key secret and webhook secret live in Secrets Manager."
  type        = string
  default     = ""
  validation {
    condition     = var.razorpay_key_id == "" || can(regex("^rzp_(test|live)_[A-Za-z0-9]+$", var.razorpay_key_id))
    error_message = "razorpay_key_id must look like rzp_test_XXXX or rzp_live_XXXX."
  }
}

variable "features" {
  description = "Feature flags passed to every service as FEATURE_* variables. Organizations must be on for the CRM, invoices and inventory pages."
  type = object({
    social_login  = optional(bool, false)
    organizations = optional(bool, true)
    mfa           = optional(bool, false)
    passkey       = optional(bool, false)
    mcp           = optional(bool, true)
    payments      = optional(bool, false)
    ai            = optional(bool, true)
  })
  default = {}
}
