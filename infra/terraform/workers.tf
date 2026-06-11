# Auto-scaling workers: each instance runs the plan-generation and
# codegeneration containers and consumes jobs from Redis on the core box.

# Internal ALB so the codegeneration sandbox-control API (port 3005) has one
# stable address even as workers come and go. nginx on the core box proxies
# /sandbox/* here; the backend calls it directly too.
resource "aws_lb" "sandbox" {
  name               = "${var.project}-sandbox"
  internal           = true
  load_balancer_type = "application"
  security_groups    = [aws_security_group.sandbox_alb.id]
  subnets            = aws_subnet.public[*].id
}

resource "aws_lb_target_group" "sandbox" {
  name     = "${var.project}-sandbox"
  port     = 3005
  protocol = "HTTP"
  vpc_id   = aws_vpc.main.id

  deregistration_delay = 30

  # The control server has no /health route; any HTTP response (even 404)
  # proves the process is alive.
  health_check {
    path                = "/"
    matcher             = "200-404"
    interval            = 30
    healthy_threshold   = 2
    unhealthy_threshold = 5
  }

  # Keep a browser session pinned to the worker that owns its sandbox.
  stickiness {
    type            = "lb_cookie"
    cookie_duration = 3600
    enabled         = true
  }
}

resource "aws_lb_listener" "sandbox" {
  load_balancer_arn = aws_lb.sandbox.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.sandbox.arn
  }
}

resource "aws_launch_template" "worker" {
  name_prefix   = "${var.project}-worker-"
  image_id      = data.aws_ssm_parameter.al2023_ami.value
  instance_type = var.worker_instance_type

  iam_instance_profile {
    name = aws_iam_instance_profile.ec2.name
  }

  vpc_security_group_ids = [aws_security_group.worker.id]

  # Baking the image tag in here means every deploy creates a new template
  # version, which triggers the ASG's rolling instance refresh below.
  user_data = base64encode(templatefile("${path.module}/templates/worker-init.sh.tpl", {
    aws_region      = var.aws_region
    project         = var.project
    ecr_registry    = local.ecr_registry
    image_tag       = var.image_tag
    core_private_ip = aws_instance.core.private_ip
    web_url         = "https://${aws_cloudfront_distribution.web.domain_name}"
  }))

  tag_specifications {
    resource_type = "instance"
    tags          = { Name = "${var.project}-worker" }
  }
}

resource "aws_autoscaling_group" "workers" {
  name = "${var.project}-workers"

  min_size         = var.worker_min_size
  max_size         = var.worker_max_size
  desired_capacity = var.worker_desired_size

  vpc_zone_identifier = aws_subnet.public[*].id
  target_group_arns   = [aws_lb_target_group.sandbox.arn]

  launch_template {
    id      = aws_launch_template.worker.id
    version = "$Latest"
  }

  # Rolling replace whenever the launch template changes (i.e. every deploy).
  # min_healthy_percentage 0 is fine with a single small worker.
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 0
    }
  }

  lifecycle {
    ignore_changes = [desired_capacity] # let the scaling policies own this
  }

  tag {
    key                 = "Name"
    value               = "${var.project}-worker"
    propagate_at_launch = true
  }
}

# --- Scaling policies -------------------------------------------------------

# Baseline: keep average CPU around 50%. Handles general load organically.
resource "aws_autoscaling_policy" "cpu_target" {
  name                   = "${var.project}-cpu-target"
  autoscaling_group_name = aws_autoscaling_group.workers.name
  policy_type            = "TargetTrackingScaling"

  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }
    target_value = 50
  }
}

# Traffic-aware scaling: the core box publishes the number of waiting BullMQ
# jobs to CloudWatch every minute (see core-init.sh.tpl). A growing backlog
# adds a worker; a drained queue removes one.
resource "aws_autoscaling_policy" "queue_scale_out" {
  name                   = "${var.project}-queue-scale-out"
  autoscaling_group_name = aws_autoscaling_group.workers.name
  policy_type            = "SimpleScaling"
  adjustment_type        = "ChangeInCapacity"
  scaling_adjustment     = 1
  cooldown               = 300
}

resource "aws_autoscaling_policy" "queue_scale_in" {
  name                   = "${var.project}-queue-scale-in"
  autoscaling_group_name = aws_autoscaling_group.workers.name
  policy_type            = "SimpleScaling"
  adjustment_type        = "ChangeInCapacity"
  scaling_adjustment     = -1
  cooldown               = 600
}

resource "aws_cloudwatch_metric_alarm" "queue_high" {
  alarm_name          = "${var.project}-queue-depth-high"
  alarm_description   = "More than 20 jobs waiting for 2 minutes - add a worker"
  namespace           = "Unlovable"
  metric_name         = "QueueDepth"
  statistic           = "Average"
  period              = 60
  evaluation_periods  = 2
  threshold           = 20
  comparison_operator = "GreaterThanOrEqualToThreshold"
  alarm_actions       = [aws_autoscaling_policy.queue_scale_out.arn]
}

resource "aws_cloudwatch_metric_alarm" "queue_low" {
  alarm_name          = "${var.project}-queue-depth-low"
  alarm_description   = "Queue near-empty for 10 minutes - remove a worker"
  namespace           = "Unlovable"
  metric_name         = "QueueDepth"
  statistic           = "Average"
  period              = 60
  evaluation_periods  = 10
  threshold           = 2
  comparison_operator = "LessThanOrEqualToThreshold"
  alarm_actions       = [aws_autoscaling_policy.queue_scale_in.arn]
}
