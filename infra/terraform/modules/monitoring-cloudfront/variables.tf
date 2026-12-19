variable "name" {
  type = string
}

variable "web_acl_name" {
  description = "Name of the CloudFront web ACL (the WebACL metric dimension)."
  type        = string
}

variable "alarm_email" {
  description = "Email subscribed to the us-east-1 alarm topic. Empty skips the subscription."
  type        = string
  default     = ""
}

variable "region_dimension" {
  description = "Value of the Region dimension on CloudFront web ACL metrics. Set to null to omit it if your metrics show none. Check in the CloudWatch console in us-east-1."
  type        = string
  default     = "Global"
}

variable "waf_blocked_alarm" {
  description = "Requests blocked by the web ACL in 5 minutes."
  type        = number
  default     = 500
}

variable "tags" {
  type    = map(string)
  default = {}
}
