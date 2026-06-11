# CloudFront in front of the core instance's nginx gateway. This gives the
# API and the WebSocket endpoints free HTTPS — without it, the HTTPS
# frontend could not call the plain-HTTP EC2 backend (mixed content).

data "aws_cloudfront_cache_policy" "caching_disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewer"
}

resource "aws_cloudfront_distribution" "api" {
  enabled     = true
  comment     = "${var.project} API gateway (backend + websockets + sandbox control)"
  price_class = "PriceClass_200"

  origin {
    origin_id   = "core-nginx"
    domain_name = aws_eip.core.public_dns

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_read_timeout    = 60 # long-lived SSE/WebSocket streams
    }
  }

  # API responses are dynamic: never cache, forward everything as-is.
  default_cache_behavior {
    target_origin_id         = "core-nginx"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.caching_disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}
