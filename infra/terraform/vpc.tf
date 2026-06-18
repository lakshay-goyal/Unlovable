# Network layout: one VPC with two public subnets across two AZs.
# Public-only keeps cost down (no NAT Gateway) — a deliberate tradeoff
# for a personal project. Security groups do the real locking-down.

data "aws_availability_zones" "available" {
  state = "available"
}

resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = "${var.project}-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "${var.project}-igw" }
}

resource "aws_subnet" "public" {
  count = 2

  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.${count.index + 1}.0/24"
  availability_zone       = data.aws_availability_zones.available.names[count.index]
  map_public_ip_on_launch = true

  tags = { Name = "${var.project}-public-${count.index + 1}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = { Name = "${var.project}-public-rt" }
}

resource "aws_route_table_association" "public" {
  count = 2

  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# AWS-managed list of CloudFront origin-facing IP ranges, so only
# CloudFront (not the whole internet) can reach the API gateway port.
data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

# --- Security groups -------------------------------------------------------
# Rules are defined as standalone resources (not inline) because the three
# groups reference each other, which would otherwise be a dependency cycle.

resource "aws_security_group" "core" {
  name        = "${var.project}-core"
  description = "Core instance: nginx gateway, backend, orchestrators, Postgres, Redis"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "worker" {
  name        = "${var.project}-worker"
  description = "Auto-scaling workers: plan-generation and codegeneration"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "sandbox_alb" {
  name        = "${var.project}-sandbox-alb"
  description = "Internal ALB in front of the worker sandbox control API"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Only CloudFront may hit the nginx gateway (port 80) on the core box.
resource "aws_vpc_security_group_ingress_rule" "core_http_from_cloudfront" {
  security_group_id = aws_security_group.core.id
  prefix_list_id    = data.aws_ec2_managed_prefix_list.cloudfront.id
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

# Workers need Redis (queues) and Postgres on the core box.
resource "aws_vpc_security_group_ingress_rule" "core_redis_from_workers" {
  security_group_id            = aws_security_group.core.id
  referenced_security_group_id = aws_security_group.worker.id
  from_port                    = 6379
  to_port                      = 6379
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "core_postgres_from_workers" {
  security_group_id            = aws_security_group.core.id
  referenced_security_group_id = aws_security_group.worker.id
  from_port                    = 5432
  to_port                      = 5432
  ip_protocol                  = "tcp"
}

# Workers query the Qdrant vector store (RAG component library) on the core box.
resource "aws_vpc_security_group_ingress_rule" "core_qdrant_from_workers" {
  security_group_id            = aws_security_group.core.id
  referenced_security_group_id = aws_security_group.worker.id
  from_port                    = 6333
  to_port                      = 6333
  ip_protocol                  = "tcp"
}

# The sandbox ALB forwards browser/backend requests to port 3005 on workers.
resource "aws_vpc_security_group_ingress_rule" "worker_sandbox_from_alb" {
  security_group_id            = aws_security_group.worker.id
  referenced_security_group_id = aws_security_group.sandbox_alb.id
  from_port                    = 3005
  to_port                      = 3005
  ip_protocol                  = "tcp"
}

# Only the core box (nginx + backend) talks to the internal ALB.
resource "aws_vpc_security_group_ingress_rule" "alb_http_from_core" {
  security_group_id            = aws_security_group.sandbox_alb.id
  referenced_security_group_id = aws_security_group.core.id
  from_port                    = 80
  to_port                      = 80
  ip_protocol                  = "tcp"
}
