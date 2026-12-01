#!/bin/bash
# Runs on the EC2 instance as root, sent by the GitHub Actions deploy job through SSM Run Command.
# Needs IMAGE (full ECR image URI with a tag) and AWS_REGION in the environment. compose.yml and Caddyfile
# in /opt/autosell are already refreshed from the repository by the caller.
set -euo pipefail
cd /opt/autosell
: "${IMAGE:?IMAGE is required}" "${AWS_REGION:?AWS_REGION is required}"

set_image() {
  { grep -v '^WEB_IMAGE=' .env || true; echo "WEB_IMAGE=$1"; } > .env.new
  chown --reference=.env .env.new
  chmod 600 .env.new
  mv .env.new .env
}
healthy() {
  for _ in $(seq 1 30); do
    if docker compose exec -T web wget -qO- http://localhost:3000/api/shop/quan-ha/menu > /dev/null 2>&1; then return 0; fi
    sleep 3
  done
  return 1
}

PREVIOUS=$(grep '^WEB_IMAGE=' .env | cut -d= -f2- || true)
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "${IMAGE%%/*}"
docker pull "$IMAGE"

# Keep the last five dumps so a bad migration can be restored by hand.
mkdir -p backups
docker compose up -d db
docker compose exec -T db pg_dump -U quanha quanha | gzip > "backups/pre-deploy-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
ls -1t backups/*.sql.gz | tail -n +6 | xargs -r rm --

set_image "$IMAGE"
docker compose run --rm --no-deps web npm run db:migrate
docker compose up -d --no-build
if healthy; then
  echo "Deployed $IMAGE"
  docker image prune -f > /dev/null
  exit 0
fi

echo "Health check failed for $IMAGE" >&2
docker compose logs --tail 40 web >&2 || true
if [ -n "$PREVIOUS" ]; then
  set_image "$PREVIOUS"
  docker compose up -d --no-build
  echo "Rolled back to $PREVIOUS (database migrations are not reverted)" >&2
fi
exit 1
