output "arns" {
  description = "Map of secret name to ARN for every secret in this module."
  value = merge(
    { for k, s in aws_secretsmanager_secret.external : k => s.arn },
    { for k, s in aws_secretsmanager_secret.managed : k => s.arn },
  )
}
