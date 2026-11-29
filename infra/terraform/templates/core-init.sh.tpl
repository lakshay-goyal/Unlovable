#!/bin/bash
# Boot script for the core instance. Installs Docker, mounts the data volume,
# pulls secrets from SSM, and starts every core service via docker compose.
set -euo pipefail
exec > /var/log/unlovable-init.log 2>&1

dnf install -y docker jq cronie
systemctl enable --now docker crond

# docker compose v2 plugin (not packaged with AL2023)
mkdir -p /usr/local/lib/docker/cli-plugins
curl -sSL "https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-$(uname -m)" \
  -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Wait for the data EBS volume, format it on first boot, mount at /data.
DATA_DEV=""
for _ in $(seq 1 30); do
  DATA_DEV=$(lsblk -dpno NAME | grep -E 'nvme1n1|xvdf' | head -1 || true)
  [ -n "$DATA_DEV" ] && break
  sleep 5
done
if ! blkid "$DATA_DEV" >/dev/null 2>&1; then
  mkfs -t xfs "$DATA_DEV"
fi
mkdir -p /data
grep -q ' /data ' /etc/fstab || echo "$DATA_DEV /data xfs defaults,nofail 0 2" >> /etc/fstab
mountpoint -q /data || mount /data
mkdir -p /data/postgres /data/redis

mkdir -p /opt/unlovable
cd /opt/unlovable

# Fetch every secret under /${project}/ into an env file. docker compose
# also reads it as .env to interpolate $${DB_PASSWORD} / $${IMAGE_TAG}.
fetch_secrets() {
  aws ssm get-parameters-by-path --path "/${project}" --with-decryption \
    --region "${aws_region}" --query "Parameters[*].[Name,Value]" --output text \
    | sed 's|^/${project}/||' | awk -F'\t' '{print $1"="$2}' > /opt/unlovable/secrets.env
  echo "IMAGE_TAG=latest" >> /opt/unlovable/secrets.env
  cp /opt/unlovable/secrets.env /opt/unlovable/.env
}
fetch_secrets

# nginx gateway: one HTTPS entry point (via CloudFront) routed by path.
cat > /opt/unlovable/gateway.conf <<'NGINX_EOF'
map $http_upgrade $connection_upgrade {
  default upgrade;
  ''      close;
}

server {
  listen 80;

  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto https;
  proxy_buffering off;       # SSE streams
  proxy_read_timeout 3600s;  # long-lived websockets

  location /ws/plans {
    proxy_pass http://plan-orchestrator:3003;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
  }

  location /ws/codegen {
    proxy_pass http://codegen-orchestrator:3004;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
  }

  location /sandbox/ {
    proxy_pass ${sandbox_alb_url};  # internal ALB -> worker ASG
  }

  location / {
    proxy_pass http://backend:3002;
  }
}
NGINX_EOF

cat > /opt/unlovable/docker-compose.yml <<'COMPOSE_EOF'
services:
  postgres:
    image: postgres:16-alpine
    container_name: unlovable-postgres
    restart: unless-stopped
    # Published to the host so worker-ASG instances can reach Postgres at the
    # core private IP. Internet exposure is blocked by the core security group
    # (ingress 5432 only from the worker SG).
    ports:
      - "5432:5432"
    environment:
      POSTGRES_USER: unlovable
      POSTGRES_PASSWORD: $${DB_PASSWORD}
      POSTGRES_DB: unlovable
    volumes:
      - /data/postgres:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U unlovable -d unlovable"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: unlovable-redis
    restart: unless-stopped
    # Published to the host so worker-ASG instances can reach the queues at the
    # core private IP. Internet exposure is blocked by the core security group
    # (ingress 6379 only from the worker SG).
    ports:
      - "6379:6379"
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - /data/redis:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 3

  qdrant:
    image: qdrant/qdrant:latest
    container_name: unlovable-qdrant
    restart: unless-stopped
    # REST 6333 published to the host so worker-ASG instances reach the vector
    # store at the core private IP. Internet exposure blocked by the core SG
    # (ingress 6333 only from the worker SG).
    ports:
      - "6333:6333"
    volumes:
      - /data/qdrant:/qdrant/storage
    healthcheck:
      test: ["CMD-SHELL", "bash -c ':> /dev/tcp/127.0.0.1/6333' || exit 1"]
      interval: 10s
      timeout: 5s
      retries: 5

  backend:
    image: ${ecr_registry}/${project}/backend:$${IMAGE_TAG}
    container_name: unlovable-backend
    restart: unless-stopped
    logging:
      driver: awslogs
      options:
        awslogs-region: ${aws_region}
        awslogs-group: /${project}/prod
        awslogs-create-group: "true"
        awslogs-stream: backend
    env_file: secrets.env
    environment:
      PORT: "3002"
      DATABASE_URL: postgresql://unlovable:$${DB_PASSWORD}@postgres:5432/unlovable
      REDIS_URL: redis://redis:6379
      AWS_REGION: ${aws_region}
      BETTER_AUTH_URL: ${api_url}
      BETTER_AUTH_TRUSTED_ORIGINS: ${web_origins}
      BACKEND_ALLOWED_ORIGINS: ${web_origins}
      PLAN_ORCHESTRATOR_URL: http://plan-orchestrator:3003
      PLAN_ORCHESTRATOR_WS_URL: ${api_url}
      CODEGEN_ORCHESTRATOR_URL: http://codegen-orchestrator:3004
      CODEGEN_ORCHESTRATOR_WS_URL: ${api_url}
      CODEGENERATION_CONTROL_URL: ${sandbox_alb_url}
      CODEGENERATION_CONTROL_PUBLIC_URL: ${api_url}
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

  plan-orchestrator:
    image: ${ecr_registry}/${project}/plan-orchestrator:$${IMAGE_TAG}
    container_name: unlovable-plan-orchestrator
    restart: unless-stopped
    logging:
      driver: awslogs
      options:
        awslogs-region: ${aws_region}
        awslogs-group: /${project}/prod
        awslogs-create-group: "true"
        awslogs-stream: plan-orchestrator
    env_file: secrets.env
    environment:
      PLAN_ORCHESTRATOR_PORT: "3003"
      PLAN_ORCHESTRATOR_URL: http://plan-orchestrator:3003
      DATABASE_URL: postgresql://unlovable:$${DB_PASSWORD}@postgres:5432/unlovable
      REDIS_URL: redis://redis:6379
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

  codegen-orchestrator:
    image: ${ecr_registry}/${project}/codegen-orchestrator:$${IMAGE_TAG}
    container_name: unlovable-codegen-orchestrator
    restart: unless-stopped
    logging:
      driver: awslogs
      options:
        awslogs-region: ${aws_region}
        awslogs-group: /${project}/prod
        awslogs-create-group: "true"
        awslogs-stream: codegen-orchestrator
    env_file: secrets.env
    environment:
      CODEGEN_ORCHESTRATOR_PORT: "3004"
      CODEGEN_ORCHESTRATOR_URL: http://codegen-orchestrator:3004
      DATABASE_URL: postgresql://unlovable:$${DB_PASSWORD}@postgres:5432/unlovable
      REDIS_URL: redis://redis:6379
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

  gateway:
    image: nginx:1.27-alpine
    container_name: unlovable-gateway
    restart: unless-stopped
    logging:
      driver: awslogs
      options:
        awslogs-region: ${aws_region}
        awslogs-group: /${project}/prod
        awslogs-create-group: "true"
        awslogs-stream: gateway
    ports:
      - "80:80"
    volumes:
      - ./gateway.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on:
      - backend
      - plan-orchestrator
      - codegen-orchestrator
COMPOSE_EOF

# Re-run by CI (via SSM) after every push: refresh secrets, pull new
# :latest images, restart what changed.
cat > /opt/unlovable/redeploy.sh <<'REDEPLOY_EOF'
#!/bin/bash
set -euo pipefail
cd /opt/unlovable
aws ecr get-login-password --region ${aws_region} \
  | docker login --username AWS --password-stdin ${ecr_registry}
aws ssm get-parameters-by-path --path "/${project}" --with-decryption \
  --region "${aws_region}" --query "Parameters[*].[Name,Value]" --output text \
  | sed 's|^/${project}/||' | awk -F'\t' '{print $1"="$2}' > secrets.env
echo "IMAGE_TAG=latest" >> secrets.env
cp secrets.env .env
# Reclaim disk BEFORE pulling. Old :latest digests left dangling by previous
# deploys can fill the 16G root, making `docker compose pull` fail with
# "no space left on device". Under `set -e` that aborts the whole redeploy
# before `up -d` runs, so the box silently keeps stale code. Pruning unused
# images first guarantees headroom; images backing running containers are kept.
docker image prune -af
docker compose pull --quiet
# Apply any pending DB migrations before rolling the services. The backend
# image ships packages/database, so a one-off container does the job.
docker compose run --rm backend bun run --cwd packages/database db:migrate
# --force-recreate: the image tag is :latest, so a new push leaves the tag
# string unchanged and `up -d` alone will NOT replace a running container
# whose only change is the underlying digest. Without this, deploys silently
# keep stale code running (e.g. the cross-site auth-cookie fix never shipped).
docker compose up -d --remove-orphans --force-recreate
# Seed the Qdrant vector store from the markdown corpus bundled in the
# plan-generation image (RAG component library). Idempotent incremental
# upsert; non-fatal so a transient embeddings/API hiccup can't block a deploy.
for i in $(seq 1 30); do
  if bash -c ':> /dev/tcp/127.0.0.1/6333' 2>/dev/null; then break; fi
  sleep 2
done
docker run --rm --network host \
  --env-file secrets.env \
  -e QDRANT_URL=http://127.0.0.1:6333 \
  ${ecr_registry}/${project}/plan-generation:latest \
  bun packages/component-library-indexer/bin/ingest.ts || echo "ingestion failed (non-fatal)"
# Reclaim disk from old :latest digests left dangling by this deploy's pulls;
# without this the 16G root fills over successive deploys (esp. the large
# plan-generation image pulled for ingestion).
docker image prune -f
REDEPLOY_EOF
chmod +x /opt/unlovable/redeploy.sh

# Publishes total waiting BullMQ jobs to CloudWatch every minute.
# This metric drives the worker ASG's queue-depth scaling alarms.
cat > /opt/unlovable/publish-queue-depth.sh <<'METRIC_EOF'
#!/bin/bash
total=0
for key in $(docker exec unlovable-redis redis-cli --scan --pattern 'bull:*:wait'); do
  n=$(docker exec unlovable-redis redis-cli llen "$key")
  total=$((total + n))
done
aws cloudwatch put-metric-data --namespace Unlovable --metric-name QueueDepth \
  --value "$total" --unit Count --region ${aws_region}
METRIC_EOF
chmod +x /opt/unlovable/publish-queue-depth.sh
echo "* * * * * root /opt/unlovable/publish-queue-depth.sh" > /etc/cron.d/unlovable-queue-depth

# First start.
aws ecr get-login-password --region ${aws_region} \
  | docker login --username AWS --password-stdin ${ecr_registry}
docker compose pull --quiet || true # images may not exist before first CI run
docker compose run --rm backend bun run --cwd packages/database db:migrate || true
docker compose up -d || true
