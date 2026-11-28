output "instance_id" {
  value = aws_instance.app.id
}

output "public_ip" {
  value = aws_eip.app.public_ip
}

output "log_group" {
  value = aws_cloudwatch_log_group.app.name
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}
