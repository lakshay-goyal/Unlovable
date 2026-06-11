output "web_url" {
  description = "Frontend URL (CloudFront -> Lambda)"
  value       = "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "api_url" {
  description = "API URL (CloudFront -> core EC2 nginx gateway)"
  value       = "https://${aws_cloudfront_distribution.api.domain_name}"
}

output "core_public_ip" {
  description = "Elastic IP of the core instance"
  value       = aws_eip.core.public_ip
}

output "sandbox_alb_dns" {
  description = "Internal ALB in front of the worker sandbox-control API"
  value       = aws_lb.sandbox.dns_name
}

output "ecr_registry" {
  description = "ECR registry that CI pushes images to"
  value       = local.ecr_registry
}

output "github_deploy_role_arn" {
  description = "IAM role ARN for the AWS_DEPLOY_ROLE_ARN GitHub secret"
  value       = aws_iam_role.github_deploy.arn
}
