variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "db_subnet_group_name" {
  type = string
}

variable "allowed_security_group_ids" {
  description = "Security groups (ECS services) allowed to connect on 5432."
  type        = list(string)
}

variable "engine_version" {
  type    = string
  default = "16.4"
}

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "allocated_storage" {
  type    = number
  default = 20
}

variable "max_allocated_storage" {
  type    = number
  default = 100
}

variable "multi_az" {
  type    = bool
  default = false
}

variable "create_read_replica" {
  description = "Create one read replica. Its identifier is in the replica_identifiers output, which the monitoring module alarms on."
  type        = bool
  default     = false
}

variable "replica_instance_class" {
  description = "Instance class of the replica. Null uses instance_class."
  type        = string
  default     = null
}

variable "backup_retention_days" {
  type    = number
  default = 7
}

variable "deletion_protection" {
  type    = bool
  default = false
}

variable "skip_final_snapshot" {
  type    = bool
  default = true
}

variable "database_name" {
  type    = string
  default = "agilesaas"
}

variable "username" {
  type    = string
  default = "agilesaas"
}

variable "app_username" {
  description = "Non-owner role the applications connect as. Created by pnpm db:migrate."
  type        = string
  default     = "agilesaas_app"
}

variable "tags" {
  type    = map(string)
  default = {}
}
