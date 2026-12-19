output "endpoint" {
  value = aws_db_instance.this.address
}

output "port" {
  value = aws_db_instance.this.port
}

output "database_name" {
  value = aws_db_instance.this.db_name
}

output "identifier" {
  value = aws_db_instance.this.identifier
}

output "replica_identifiers" {
  description = "Identifiers of read replicas. Pass to the monitoring module as db_replica_identifiers."
  value       = aws_db_instance.replica[*].identifier
}

output "security_group_id" {
  value = aws_security_group.db.id
}

output "app_username" {
  value = var.app_username
}

output "app_password" {
  description = "Password for the app role. Passed to the migrator as APP_DB_PASSWORD."
  value       = random_password.app.result
  sensitive   = true
}

output "app_database_url" {
  description = "Connection URL for the non-owner app role the services use as DATABASE_URL."
  value       = "postgres://${var.app_username}:${random_password.app.result}@${aws_db_instance.this.address}:${aws_db_instance.this.port}/${aws_db_instance.this.db_name}?sslmode=require"
  sensitive   = true
}

output "database_url" {
  description = "Owner (master) URL for migrations only. Never give it to services. sslmode=require is set because RDS enforces TLS-capable endpoints."
  value       = "postgres://${aws_db_instance.this.username}:${random_password.master.result}@${aws_db_instance.this.address}:${aws_db_instance.this.port}/${aws_db_instance.this.db_name}?sslmode=require"
  sensitive   = true
}
