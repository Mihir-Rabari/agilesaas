# Alarm for the CloudFront web ACL. CloudFront web ACL metrics are published in us-east-1, and an alarm
# can only notify an SNS topic in its own region, so this module has its own topic. Call it with
# providers = { aws = aws.us_east_1 }.

resource "aws_sns_topic" "alarms" {
  name = "${var.name}-alarms-us-east-1"
  tags = var.tags
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alarm_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

resource "aws_cloudwatch_metric_alarm" "waf_blocked" {
  alarm_name          = "${var.name}-waf-cloudfront-blocked-spike"
  alarm_description   = "The CloudFront web ACL blocked more than ${var.waf_blocked_alarm} requests in 5 minutes. Runbook: docs/monitoring.md#waf-blocked-spike"
  namespace           = "AWS/WAFV2"
  metric_name         = "BlockedRequests"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.waf_blocked_alarm
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = merge(
    { WebACL = var.web_acl_name, Rule = "ALL" },
    var.region_dimension == null ? {} : { Region = var.region_dimension },
  )
  alarm_actions = [aws_sns_topic.alarms.arn]
  ok_actions    = [aws_sns_topic.alarms.arn]
  tags          = var.tags
}
