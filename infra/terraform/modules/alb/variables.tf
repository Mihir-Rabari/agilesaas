variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "certificate_arn" {
  description = "ACM certificate ARN in the same region. Empty means HTTP only (dev)."
  type        = string
  default     = ""
}

variable "ingress_cidrs" {
  description = "CIDRs allowed to reach the ALB. Use the CloudFront managed prefix list via ingress_prefix_list_ids when fronting with CloudFront."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "ingress_prefix_list_ids" {
  type    = list(string)
  default = []
}

variable "deletion_protection" {
  type    = bool
  default = false
}

variable "access_logs_bucket" {
  description = "Optional S3 bucket for ALB access logs. The bucket policy must allow the regional ELB principal."
  type        = string
  default     = ""
}

variable "tags" {
  type    = map(string)
  default = {}
}
