output "primary_endpoint" {
  value = aws_elasticache_replication_group.this.primary_endpoint_address
}

output "redis_url" {
  description = "rediss:// URL (TLS is enabled)."
  value       = "rediss://${aws_elasticache_replication_group.this.primary_endpoint_address}:6379"
}

output "security_group_id" {
  value = aws_security_group.redis.id
}

output "node_ids" {
  description = "CloudWatch CacheClusterId of each node (<name>-001, <name>-002, ...). Computed from num_cache_clusters so it is known at plan time."
  value       = [for i in range(var.num_cache_clusters) : format("%s-%03d", var.name, i + 1)]
}
