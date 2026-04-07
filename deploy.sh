#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy.sh – Build and run the ksv-app Docker container
#
# Usage:
#   chmod +x deploy.sh
#   ./deploy.sh
#
# Prerequisites on the server:
#   1. Docker installed and running
#   2. .env file present in the same directory as this script
#      (copy .env.example → .env and fill in all values)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

IMAGE_NAME="ksv-app"
CONTAINER_NAME="ksv-app"
HOST_PORT="3709"
INTERNAL_PORT="3000"
ENV_FILE=".env"

# ── Validate .env exists ──────────────────────────────────────────────────────
if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Copy .env.example to .env and fill in the values."
  exit 1
fi

# ── Read NEXT_PUBLIC_GQL_PROXY_KEY from .env for build-arg ───────────────────
GQL_PROXY_KEY_VALUE=$(grep -E '^NEXT_PUBLIC_GQL_PROXY_KEY=' "$ENV_FILE" | cut -d'=' -f2- || true)

echo "──────────────────────────────────────────"
echo " Building image: $IMAGE_NAME"
echo "──────────────────────────────────────────"
docker build \
  --build-arg "NEXT_PUBLIC_GQL_PROXY_KEY=${GQL_PROXY_KEY_VALUE}" \
  -t "$IMAGE_NAME" \
  .

echo ""
echo "──────────────────────────────────────────"
echo " Stopping old container (if any)..."
echo "──────────────────────────────────────────"
docker stop "$CONTAINER_NAME" 2>/dev/null || true
docker rm   "$CONTAINER_NAME" 2>/dev/null || true

echo ""
echo "──────────────────────────────────────────"
echo " Starting container on port $HOST_PORT..."
echo "──────────────────────────────────────────"
docker run -d \
  --name "$CONTAINER_NAME" \
  --restart unless-stopped \
  --env-file "$ENV_FILE" \
  -p "${HOST_PORT}:${INTERNAL_PORT}" \
  "$IMAGE_NAME"

echo ""
echo "✔  Container started: http://localhost:$HOST_PORT"
echo "   Logs: docker logs -f $CONTAINER_NAME"
