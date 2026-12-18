variable "name" {
  description = "Resource name prefix, for example prod-migrate."
  type        = string
}

variable "vpc_id" {
  type = string
}

variable "image" {
  description = "Migrator image reference. The deploy workflow registers a new task definition revision with the image it just built."
  type        = string
}

variable "command" {
  description = "Container command. Runs the db:migrate script of the root package."
  type        = list(string)
  default     = ["pnpm", "db:migrate"]
}

variable "environment" {
  description = "Plain environment variables, for example APP_DB_ROLE."
  type        = map(string)
  default     = {}
}

variable "secret_arns" {
  description = "Environment variable name to Secrets Manager ARN, for example MIGRATION_DATABASE_URL and APP_DB_PASSWORD."
  type        = map(string)
}

variable "cpu" {
  type    = number
  default = 256
}

variable "memory" {
  type    = number
  default = 512
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "tags" {
  type    = map(string)
  default = {}
}
