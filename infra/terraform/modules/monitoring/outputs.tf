output "alarm_topic_arn" {
  value = aws_sns_topic.alarms.arn
}

output "dashboard_names" {
  value = concat([for d in aws_cloudwatch_dashboard.service : d.dashboard_name], [aws_cloudwatch_dashboard.platform.dashboard_name])
}
