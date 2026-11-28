# 2. Deployment

- One EC2, Docker Compose: app + Caddy (HTTPS).
- Terraform: EC2, security group, IAM role, log group (`retention_in_days = 7`).
- Role: `logs:CreateLogStream`, `logs:PutLogEvents`.
- Secrets in env, never in the repo.
- Logs: pino JSON to stdout; Docker `awslogs` driver ships it, `mode: non-blocking`, `max-buffer-size: 4m`.

**Why:** the mic needs HTTPS. No AWS keys in the app. A slow CloudWatch must not freeze the app.
