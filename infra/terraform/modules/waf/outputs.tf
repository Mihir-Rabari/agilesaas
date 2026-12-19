output "web_acl_arn" {
  value = aws_wafv2_web_acl.this.arn
}

output "web_acl_name" {
  description = "Value of the WebACL dimension on AWS/WAFV2 metrics."
  value       = aws_wafv2_web_acl.this.name
}
