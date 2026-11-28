#!/bin/bash
# Runs on the server, sent by CI over SSM: deploy.sh <commit SHA>
# TAG in .env is always the last healthy version, so an interrupted deploy can't
# change what the next one rolls back to.
# The output lands in public CI logs: no container logs, no domain name.
set -euo pipefail

new=$1
cd "${APP_DIR:-/opt/talkthrough}"
old=$(sed -n 's/^TAG=//p' .env)
domain=$(sed -n 's/^SITE_ADDRESS=//p' .env)

start() {
  TAG=$1 docker compose up -d --no-build --pull never --remove-orphans
}

get() {
  curl -fs -m 5 --resolve "$domain:443:127.0.0.1" "https://$domain$1"
}

# Through Caddy, like a real user: the API and the page.
healthy() {
  local deadline=$((SECONDS + 60))
  while ((SECONDS < deadline)); do
    if get /api/health | grep -F '"status":"ok"' >/dev/null && get / | grep -F 'id="root"' >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

timeout 60 git fetch -q origin

# Runs can finish out of order. To go back on purpose, revert the commit.
if [ "$new" != "$old" ] && git merge-base --is-ancestor "$new" "$old"; then
  echo "Skipped: a newer version is already running."
  exit 0
fi

# Nothing running is touched until the new images are here.
if ! { git checkout -q --detach "$new" &&
  TAG=$new docker compose config -q &&
  TAG=$new timeout 300 docker compose pull -q; }; then
  git checkout -q --detach "$old"
  echo "Deploy failed before the restart: $old is still running."
  exit 1
fi

if start "$new" && healthy; then
  sed -i "s/^TAG=.*/TAG=$new/" .env
  docker image prune -af --filter "label=org.opencontainers.image.source=https://github.com/denleonchev/talkthrough" >/dev/null || true
  echo "Deployed $new."
  exit 0
fi

echo "$new is not healthy, rolling back to $old."
docker compose ps -a --format '{{.Service}}: {{.Status}}' || true
git checkout -q --detach "$old"
if start "$old" && healthy; then
  echo "Rolled back: $old is running."
else
  echo "ROLLBACK FAILED: the server needs manual repair."
fi
exit 1
