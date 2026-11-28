terraform {
  required_version = ">= 1.15"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.29"
    }
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = { Project = "talkthrough" }
  }
}

# Reads CLOUDFLARE_API_TOKEN from env.
provider "cloudflare" {}
