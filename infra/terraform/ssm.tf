# Application secrets live in SSM Parameter Store as SecureStrings.
# Terraform only creates placeholders; set the real values once with:
#
#   aws ssm put-parameter --name /unlovable/<NAME> --type SecureString \
#     --overwrite --value '<secret>'
#
# Instances fetch everything under /unlovable/ at boot and write it to an
# env file, so secrets never appear in images, user_data, or state diffs.

locals {
  secret_names = [
    "BETTER_AUTH_SECRET",
    "PLAN_STREAM_TOKEN_SECRET",
    "CODEGEN_STREAM_TOKEN_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_WEB_CLIENT_ID",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "OPENROUTER_API_KEY",
    "E2B_API_KEY",
    "DB_PASSWORD",
  ]
}

resource "aws_ssm_parameter" "secrets" {
  for_each = toset(local.secret_names)

  name  = "/${var.project}/${each.key}"
  type  = "SecureString"
  value = "CHANGE_ME"

  # Real values are set outside Terraform; never overwrite them on apply.
  lifecycle {
    ignore_changes = [value]
  }
}
