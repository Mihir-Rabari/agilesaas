variable "name" {
  type = string
}

variable "origin_domain_name" {
  description = "ALB DNS name (or an alias that matches the ALB certificate)."
  type        = string
}

variable "aliases" {
  description = "Custom domain names served by the distribution. Requires certificate_arn."
  type        = list(string)
  default     = []
}

variable "certificate_arn" {
  description = "ACM certificate in us-east-1 for the aliases. Empty uses the default CloudFront certificate."
  type        = string
  default     = ""
}

variable "origin_protocol_policy" {
  description = "http-only for dev ALBs without TLS, https-only otherwise."
  type        = string
  default     = "https-only"
}

variable "web_acl_arn" {
  description = "CLOUDFRONT-scope WAF ACL ARN. Empty disables."
  type        = string
  default     = ""
}

variable "origin_verify_header_value" {
  description = "Shared secret sent to the origin as X-Origin-Verify. Optional hardening: have the ALB reject requests without it."
  type        = string
  default     = ""
  sensitive   = true
}

variable "price_class" {
  type    = string
  default = "PriceClass_100"
}

variable "tags" {
  type    = map(string)
  default = {}
}
