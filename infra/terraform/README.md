# Unlovable on AWS — Terraform

```
Users ──► CloudFront (web) ──► Lambda (Next.js + Lambda Web Adapter)
Users ──► CloudFront (api) ──► core EC2 ── nginx gateway
                                 │   ├─ /            → backend :3002
                                 │   ├─ /ws/plans    → plan-orchestrator :3003
                                 │   ├─ /ws/codegen  → codegen-orchestrator :3004
                                 │   └─ /sandbox/*   → internal ALB ─► worker ASG :3005
                                 ├─ Postgres + Redis (data on separate EBS volume)
                                 └─ cron: publishes BullMQ queue depth → CloudWatch

Worker ASG (t3.micro, 1–3 instances)
  ├─ plan-generation + codegeneration containers
  ├─ scales on average CPU (target 50%)
  └─ scales on queue backlog (QueueDepth alarms)
```

The active production deployment uses a Mac and Cloudflare Tunnel. See the
[Mac deployment runbook](../../docs/deployment-runbook.html) for its setup and
release process. This directory describes the legacy AWS deployment. The AWS
workflow is available in Git history before the Mac deployment switch.

The legacy AWS workflow was originally at `.github/workflows/deploy.yml`: every
push to `main` builds all Docker images, pushes them to ECR, runs
`terraform apply`, and rolls the Lambda, the worker ASG, and the core box.

## One-time setup

### 1. State bucket

```bash
aws s3 mb s3://<your-state-bucket> --region ap-south-1
```

Put the bucket name in `versions.tf` (`backend "s3"` block).

### 2. First apply (locally, with your own AWS credentials)

The first apply must run locally because the GitHub deploy role doesn't exist
yet — and only partially, because the Lambda needs an image that CI hasn't built
yet:

```bash
cd infra/terraform
terraform init
terraform apply -target=aws_ecr_repository.repos \
                -target=aws_iam_role.github_deploy \
                -target=aws_iam_role_policy_attachment.github_deploy_admin \
                -target=aws_ssm_parameter.secrets
```

### 3. Set the real secret values

Each parameter was created as `CHANGE_ME`. Set real values (no quotes or spaces
inside values — they're sourced by shell scripts):

```bash
aws ssm put-parameter --name /unlovable/DB_PASSWORD --type SecureString --overwrite --value '<value>'
aws ssm put-parameter --name /unlovable/BETTER_AUTH_SECRET --type SecureString --overwrite --value '<value>'
# ...same for the rest (see ssm.tf for the full list)
```

### 4. GitHub repository settings

- **Secret** `AWS_DEPLOY_ROLE_ARN`: the `github_deploy_role_arn` output.
- **Variables** `WEB_URL` and `API_URL`: leave unset for now (step 6).

### 5. First deploy

Push to `main`. CI builds and pushes all images, then `terraform apply` creates
everything else (Lambda, CloudFront, EC2, ASG, ALB).

### 6. Bake the real URLs into the frontend

`NEXT_PUBLIC_*` URLs are inlined into the web bundle at build time, and the
CloudFront domains only exist after the first full apply. So once:

```bash
terraform output web_url   # → GitHub variable WEB_URL
terraform output api_url   # → GitHub variable API_URL
```

Set both repo variables and push again (or re-run the workflow). The frontend
now points at the right API.

### 7. Database schema

Nothing to do — every deploy runs `db:migrate` in a one-off backend container on
the core box (see `redeploy.sh` in `core-init.sh.tpl`) before restarting
services, so the schema is always up to date.

## Day-to-day

- **Deploy**: push to `main`. Workers roll automatically (instance refresh),
  core box re-pulls `:latest`, Lambda gets the SHA-tagged image.
- **Scale knobs**: `worker_min_size` / `worker_max_size` /
  `worker_instance_type` in `variables.tf`.
- **Logs**: `aws ssm start-session --target <id>` then `docker logs ...`; Lambda
  logs are in CloudWatch.

## Deliberate tradeoffs (interview talking points)

- **Public subnets only** — no NAT Gateway (~$35/mo saved); security groups
  restrict everything (CloudFront prefix list for port 80, SG-to-SG rules for
  Redis/Postgres/sandbox).
- **Self-hosted Postgres/Redis on EC2** instead of RDS/ElastiCache — cheap, data
  survives on a dedicated EBS volume; managed services are the obvious
  production upgrade.
- **CloudFront in front of EC2** solves HTTPS/mixed-content without owning a
  domain or an ACM cert.
- **Two scaling signals** on the worker ASG: CPU target tracking as the
  baseline, plus queue-depth alarms fed by a custom CloudWatch metric so scaling
  follows the actual job backlog.
- **OIDC for CI** — no long-lived AWS keys in GitHub; **SSM everywhere** — no
  SSH keys or open port 22.
