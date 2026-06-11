# One ECR repository per Docker image. CI pushes :latest and :<git-sha>.

data "aws_caller_identity" "current" {}

locals {
  ecr_registry = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com"

  services = [
    "web",
    "backend",
    "plan-orchestrator",
    "codegen-orchestrator",
    "plan-generation",
    "codegeneration",
  ]
}

resource "aws_ecr_repository" "repos" {
  for_each = toset(local.services)

  name         = "${var.project}/${each.key}"
  force_delete = true
}

# Keep only the 10 most recent images per repo to stay inside the free tier.
resource "aws_ecr_lifecycle_policy" "keep_last_10" {
  for_each = aws_ecr_repository.repos

  repository = each.value.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep last 10 images"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 10
      }
      action = { type = "expire" }
    }]
  })
}
