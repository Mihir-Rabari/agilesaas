variable "name" {
  description = "Name prefix for all network resources."
  type        = string
}

variable "cidr" {
  description = "VPC CIDR block."
  type        = string
  default     = "10.0.0.0/16"
}

variable "az_count" {
  description = "Number of availability zones to use."
  type        = number
  default     = 2
}

variable "single_nat_gateway" {
  description = "Use one NAT gateway for all private subnets (cheaper, less available). Use false in prod."
  type        = bool
  default     = true
}

variable "tags" {
  type    = map(string)
  default = {}
}
