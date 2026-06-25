#!/bin/bash
# Boot script for worker instances. Pulls the two worker images from ECR and
# points them at Redis/Postgres on the core box.
set -euo pipefail
exec > /var/log/unlovable-init.log 2>&1

dnf install -y docker
systemctl enable --now docker

aws ecr get-login-password --region ${aws_region} \
  | docker login --username AWS --password-stdin ${ecr_registry}

# Same secrets as the core box, fetched from SSM Parameter Store.
mkdir -p /opt/unlovable
aws ssm get-parameters-by-path --path "/${project}" --with-decryption \
  --region "${aws_region}" --query "Parameters[*].[Name,Value]" --output text \
  | sed 's|^/${project}/||' | awk -F'\t' '{print $1"="$2}' > /opt/unlovable/secrets.env

source /opt/unlovable/secrets.env
DB_URL="postgresql://unlovable:$${DB_PASSWORD}@${core_private_ip}:5432/unlovable"

docker run -d --name plan-generation --restart always \
  --log-driver awslogs \
  --log-opt awslogs-region=${aws_region} \
  --log-opt awslogs-group=/${project}/prod \
  --log-opt awslogs-create-group=true \
  --log-opt awslogs-stream=plan-generation \
  --env-file /opt/unlovable/secrets.env \
  -e REDIS_URL="redis://${core_private_ip}:6379" \
  -e DATABASE_URL="$${DB_URL}" \
  -e QDRANT_URL="http://${core_private_ip}:6333" \
  ${ecr_registry}/${project}/plan-generation:${image_tag}

# Sandbox control API on 3005 receives traffic through the internal ALB.
docker run -d --name codegeneration --restart always -p 3005:3005 \
  --log-driver awslogs \
  --log-opt awslogs-region=${aws_region} \
  --log-opt awslogs-group=/${project}/prod \
  --log-opt awslogs-create-group=true \
  --log-opt awslogs-stream=codegeneration \
  --env-file /opt/unlovable/secrets.env \
  -e REDIS_URL="redis://${core_private_ip}:6379" \
  -e DATABASE_URL="$${DB_URL}" \
  -e CODEGENERATION_CONTROL_PORT=3005 \
  -e CODEGENERATION_CONTROL_URL=http://localhost:3005 \
  -e CODEGENERATION_ALLOWED_ORIGINS=${web_url} \
  -e AWS_REGION=${aws_region} \
  ${ecr_registry}/${project}/codegeneration:${image_tag}
