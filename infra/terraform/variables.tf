variable "project" {
  description = "Name prefix for every resource"
  type        = string
  default     = "unlovable"
}

variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "ap-south-1"
}

variable "github_repo" {
  description = "GitHub repository (owner/name) allowed to deploy via OIDC"
  type        = string
  default     = "lakshay-goyal/Unlovable"
}

variable "web_domain" {
  description = "Custom domain served by the web CloudFront distribution. DNS for this name is managed externally at Hostinger (CNAME -> the distribution)."
  type        = string
  default     = "unlovable.lakshaygoyal.in"
}

# Free-plan AWS accounts can only launch free-tier-eligible instance types.
# c7i-flex.large is the eligible x86 type with the most memory after
# m7i-flex.large (the workers' t3.micro is also eligible).
variable "core_instance_type" {
  description = "Instance type for the core box (backend, orchestrators, Postgres, Redis)"
  type        = string
  default     = "c7i-flex.large"
}

# t3.micro (1 GiB RAM) is the smallest instance that can reliably run the two
# worker containers. t3.nano (512 MiB) exists but will OOM under load.
variable "worker_instance_type" {
  description = "Instance type for the auto-scaling workers"
  type        = string
  default     = "t3.micro"
}

variable "worker_min_size" {
  description = "Minimum number of worker instances"
  type        = number
  default     = 1
}

variable "worker_max_size" {
  description = "Maximum number of worker instances"
  type        = number
  default     = 3
}

variable "worker_desired_size" {
  description = "Default number of worker instances"
  type        = number
  default     = 1
}

# CI passes the git SHA here. Used by the web Lambda and the worker
# launch template; the core instance always tracks the :latest tag.
variable "image_tag" {
  description = "Docker image tag to deploy"
  type        = string
  default     = "latest"
}
