variable "region" {
  description = "AWS region"
  type        = string
}

variable "domain" {
  description = "Full domain name of the page, without https://"
  type        = string
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone that holds the domain"
  type        = string
}

variable "instance_type" {
  description = "EC2 instance type (x86_64)"
  type        = string
  default     = "t3.small"
}
