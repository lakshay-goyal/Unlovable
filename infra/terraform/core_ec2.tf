# The "core" box runs everything stateful or single-instance:
# nginx gateway, backend, both orchestrators, Postgres, and Redis —
# all via docker compose, set up by the user_data boot script.

data "aws_ssm_parameter" "al2023_ami" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

# Stable public address; created standalone so CloudFront can point at it
# without depending on the instance itself.
resource "aws_eip" "core" {
  domain = "vpc"

  tags = { Name = "${var.project}-core" }
}

resource "aws_instance" "core" {
  ami           = data.aws_ssm_parameter.al2023_ami.value
  instance_type = var.core_instance_type
  subnet_id     = aws_subnet.public[0].id

  # Fixed private IP so workers can reach Redis/Postgres without any
  # service discovery.
  private_ip = "10.0.1.10"

  vpc_security_group_ids = [aws_security_group.core.id]
  iam_instance_profile   = aws_iam_instance_profile.ec2.name

  user_data = templatefile("${path.module}/templates/core-init.sh.tpl", {
    aws_region   = var.aws_region
    project      = var.project
    ecr_registry = local.ecr_registry
    api_url      = "https://${aws_cloudfront_distribution.api.domain_name}"
    web_url      = "https://${aws_cloudfront_distribution.web.domain_name}"
    # Both the CloudFront default domain and the custom domain are valid web
    # origins; better-auth and CORS must trust both or auth breaks on whichever
    # one the user actually visits.
    web_origins     = "https://${aws_cloudfront_distribution.web.domain_name},https://${var.web_domain}"
    sandbox_alb_url = "http://${aws_lb.sandbox.dns_name}"
  })

  root_block_device {
    volume_size = 16
    volume_type = "gp3"
  }

  # New deployments arrive via SSM (`redeploy.sh`), not by replacing the
  # instance. Ignoring AMI updates avoids surprise rebuilds of the DB box.
  lifecycle {
    ignore_changes = [ami, user_data]
  }

  tags = { Name = "${var.project}-core" }
}

resource "aws_eip_association" "core" {
  instance_id   = aws_instance.core.id
  allocation_id = aws_eip.core.id
}

# Separate volume for Postgres/Redis data: survives instance replacement.
resource "aws_ebs_volume" "data" {
  availability_zone = aws_subnet.public[0].availability_zone
  size              = 20
  type              = "gp3"

  tags = { Name = "${var.project}-data" }
}

resource "aws_volume_attachment" "data" {
  device_name = "/dev/xvdf"
  volume_id   = aws_ebs_volume.data.id
  instance_id = aws_instance.core.id
}
