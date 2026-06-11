terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }

  # Remote state lives in S3. Create the bucket once by hand (see README),
  # then run `terraform init`. `use_lockfile` enables S3-native state locking,
  # so no DynamoDB table is needed.
  backend "s3" {
    bucket       = "unlovable-terraform-state" # change to your bucket name
    key          = "unlovable/terraform.tfstate"
    region       = "ap-south-1"
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = var.project
      ManagedBy = "terraform"
    }
  }
}
