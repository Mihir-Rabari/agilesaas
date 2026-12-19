output "security_group_id" {
  description = "Add this to the database security group allow list."
  value       = aws_security_group.this.id
}

output "task_definition_family" {
  value = aws_ecs_task_definition.this.family
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.this.name
}
