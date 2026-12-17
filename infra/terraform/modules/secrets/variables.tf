variable "prefix" {
  description = "Secret name prefix, for example agilesaas/prod."
  type        = string
}

variable "secret_names" {
  description = "Secrets whose values are set out of band (aws secretsmanager put-secret-value). Terraform creates the empty shell and never overwrites the value."
  type        = set(string)
  default     = []
}

variable "managed_secret_names" {
  description = "Names of secrets whose values Terraform sets (for example DATABASE_URL). Must match the keys of managed_secret_values."
  type        = set(string)
  default     = []
}

variable "managed_secret_values" {
  type      = map(string)
  default   = {}
  sensitive = true
}

variable "recovery_window_days" {
  type    = number
  default = 7
}

variable "tags" {
  type    = map(string)
  default = {}
}
