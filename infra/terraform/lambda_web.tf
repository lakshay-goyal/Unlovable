# Next.js frontend on Lambda. The image is the normal production web image
# wrapped with the AWS Lambda Web Adapter (see apps/docker/web-lambda-adapter.Dockerfile),
# exposed through a Function URL with CloudFront caching static assets.

resource "aws_lambda_function" "web" {
  function_name = "${var.project}-web"
  package_type  = "Image"
  image_uri     = "${aws_ecr_repository.repos["web"].repository_url}:${var.image_tag}"
  role          = aws_iam_role.lambda.arn

  timeout     = 30
  memory_size = 1024 # Lambda CPU scales with memory; 1024 keeps SSR responsive

  environment {
    variables = {
      PORT                 = "3001"
      BACKEND_INTERNAL_URL = "https://${aws_cloudfront_distribution.api.domain_name}"
    }
  }
}

resource "aws_lambda_function_url" "web" {
  function_name      = aws_lambda_function.web.function_name
  authorization_type = "NONE"
}

resource "aws_lambda_permission" "public_url" {
  statement_id           = "AllowPublicFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.web.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

# Accounts created after ~2024 block public function URLs unless
# lambda:InvokeFunction is also granted publicly. The FunctionUrlAuthType
# condition is not supported on this action, so the grant is unconditional —
# acceptable here because the function only serves the public website.
resource "aws_lambda_permission" "public_invoke" {
  statement_id  = "AllowPublicInvokeViaUrl"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.web.function_name
  principal     = "*"
}

data "aws_cloudfront_cache_policy" "caching_optimized" {
  name = "Managed-CachingOptimized"
}

# Lambda Function URLs reject requests whose Host header is not their own,
# so the origin request policy must drop the viewer's Host header.
data "aws_cloudfront_origin_request_policy" "all_viewer_except_host" {
  name = "Managed-AllViewerExceptHostHeader"
}

resource "aws_cloudfront_distribution" "web" {
  enabled     = true
  comment     = "${var.project} web frontend (Next.js on Lambda)"
  price_class = "PriceClass_200"
  aliases     = [var.web_domain]

  origin {
    origin_id = "web-lambda"
    # Function URL looks like https://abc123.lambda-url.region.on.aws/ -
    # CloudFront wants just the hostname.
    domain_name = trimsuffix(trimprefix(aws_lambda_function_url.web.function_url, "https://"), "/")

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  # Pages are server-rendered: no caching.
  default_cache_behavior {
    target_origin_id         = "web-lambda"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.caching_disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
  }

  # Hashed build assets are immutable: cache them at the edge.
  ordered_cache_behavior {
    path_pattern             = "/_next/static/*"
    target_origin_id         = "web-lambda"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.caching_optimized.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.web.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
