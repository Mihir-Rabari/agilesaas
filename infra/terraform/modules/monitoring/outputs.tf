output "alarm_topic_arn" {
  value = aws_sns_topic.alarms.arn
}

output "dashboard_names" {
  value = concat([for d in aws_cloudwatch_dashboard.service : d.dashboard_name], [aws_cloudwatch_dashboard.platform.dashboard_name])
}

output "replica_lag_alarm_names" {
  description = "ReplicaLag alarm names, keyed by replica identifier."
  value       = { for k, a in aws_cloudwatch_metric_alarm.db_replica_lag : k => a.alarm_name }
}
