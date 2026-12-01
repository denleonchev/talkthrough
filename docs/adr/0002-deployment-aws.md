# 2. Deployment

- One EC2, Docker Compose: API + Caddy (HTTPS, serves the page, proxies `/api`).
- Terraform, run locally with local state: AWS resources and a DNS-only Cloudflare record.
- GitHub Actions builds two images (API, Caddy with the page) per commit on main, pushes them to GHCR and deploys them over SSM, with OIDC for AWS access. No SSH.
- Failed health check → roll back to the previous images.
- Secrets in env, never in the repo.
- Logs: pino JSON to stdout → Docker `awslogs` driver, non-blocking → CloudWatch.

**Why:** sessions and Chromium run in memory, so one long-running server is enough for a prototype. The mic needs HTTPS, and Caddy gets the certificates itself. Terraform keeps the setup in code. No AWS keys in the app or GitHub. A slow CloudWatch must not freeze the app.

**Limit:** a deploy drops live sessions.
