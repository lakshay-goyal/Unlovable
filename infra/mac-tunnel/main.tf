terraform {
  required_version = ">= 1.10.0"

  backend "local" {}

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "5.29.0"
    }
  }
}

variable "cloudflare_account_id" {
  description = "ID of the Cloudflare account that owns the Tunnel."
  type        = string
}

variable "cloudflare_zone_id" {
  description = "ID of the existing Cloudflare DNS zone."
  type        = string
}

variable "hostname" {
  description = "Public hostname in the existing Cloudflare zone."
  type        = string
}

resource "cloudflare_zero_trust_tunnel_cloudflared" "unlovable" {
  account_id = var.cloudflare_account_id
  name       = "unlovable"
  config_src = "cloudflare"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_zero_trust_tunnel_cloudflared_config" "unlovable" {
  account_id = var.cloudflare_account_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.unlovable.id
  config = {
    ingress = [
      { hostname = var.hostname, service = "http://gateway:8080" },
      { service = "http_status:404" }
    ]
  }
}

resource "cloudflare_dns_record" "unlovable" {
  zone_id = var.cloudflare_zone_id
  name    = var.hostname
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.unlovable.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1

  lifecycle {
    prevent_destroy = true
  }
}

output "tunnel_id" {
  value = cloudflare_zero_trust_tunnel_cloudflared.unlovable.id
}
