# Custom domain (unlovable.lakshaygoyal.in) for the web CloudFront distribution.
#
# DNS for lakshaygoyal.in is hosted at Hostinger (ns1/ns2.dns-parking.com), not
# Route 53, so the validation CNAME and the final app CNAME are created out of
# band in Hostinger (we surface the exact records via outputs below). Terraform
# only owns the ACM certificate and the distribution's alias/cert wiring.

resource "aws_acm_certificate" "web" {
  provider          = aws.us_east_1
  domain_name       = var.web_domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# Waits until the DNS validation record (added in Hostinger) has propagated and
# AWS marks the certificate ISSUED. No record is created here because the zone
# is external.
resource "aws_acm_certificate_validation" "web" {
  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.web.arn
}

# The exact CNAME to add in Hostinger to validate the certificate.
output "web_domain_acm_validation_record" {
  description = "Add this CNAME in Hostinger DNS to validate the web certificate"
  value = {
    for option in aws_acm_certificate.web.domain_validation_options :
    option.domain_name => {
      name  = option.resource_record_name
      type  = option.resource_record_type
      value = option.resource_record_value
    }
  }
}

# The CNAME that points the custom domain at the distribution.
output "web_domain_cname_target" {
  description = "In Hostinger, CNAME the web_domain -> this value"
  value       = aws_cloudfront_distribution.web.domain_name
}
