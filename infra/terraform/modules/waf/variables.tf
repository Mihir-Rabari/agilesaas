variable "name" {
  type = string
}

variable "scope" {
  description = "REGIONAL for ALB, CLOUDFRONT for distributions (must be created in us-east-1)."
  type        = string
  default     = "REGIONAL"

  validation {
    condition     = contains(["REGIONAL", "CLOUDFRONT"], var.scope)
    error_message = "scope must be REGIONAL or CLOUDFRONT."
  }
}

variable "resource_arn" {
  description = "ALB ARN to associate. Leave empty for CLOUDFRONT scope (attach via the distribution)."
  type        = string
  default     = ""
}

variable "rate_limit_per_5min" {
  description = "Requests per 5 minutes per IP before blocking."
  type        = number
  default     = 2000
}

variable "tags" {
  type    = map(string)
  default = {}
}
