resource "aws_secretsmanager_secret" "external" {
  for_each                = var.secret_names
  name                    = "${var.prefix}/${each.key}"
  recovery_window_in_days = var.recovery_window_days
  tags                    = var.tags
}

resource "aws_secretsmanager_secret" "managed" {
  for_each                = var.managed_secret_names
  name                    = "${var.prefix}/${each.key}"
  recovery_window_in_days = var.recovery_window_days
  tags                    = var.tags
}

resource "aws_secretsmanager_secret_version" "managed" {
  for_each      = var.managed_secret_names
  secret_id     = aws_secretsmanager_secret.managed[each.key].id
  secret_string = var.managed_secret_values[each.key]
}
