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
  description = "Map of service name to its ECS service name and target group ARN suffix."
  type = map(object({
    service_name            = string
    target_group_arn_suffix = string
  }))
}

variable "db_instance_identifier" {
  type = string
}

variable "cpu_alarm_percent" {
  type    = number
  default = 85
}

variable "tags" {
  type    = map(string)
  default = {}
}
