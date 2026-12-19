output "alb_dns_name" {
  description = "Point DNS (CNAME or alias) for each app domain here."
  value       = module.alb.dns_name
}

output "ecr_repositories" {
  value = { for k, m in module.ecr : k => m.repository_url }
}

output "cluster_name" {
  value = module.cluster.cluster_name
}

output "service_names" {
  value = {
    web   = module.svc_web.service_name
    admin = module.svc_admin.service_name
    mcp   = module.svc_mcp.service_name
  }
}

output "secret_arns" {
  value = module.secrets.arns
}

output "cloudfront_domain" {
  value = var.enable_cloudfront ? module.cloudfront[0].domain_name : null
}
