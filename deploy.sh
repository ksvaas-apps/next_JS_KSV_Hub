#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# deploy.sh – Build and run the ksv-app via Docker Compose
#
# Usage:
#   chmod +x deploy.sh
#   ./deploy.sh
#
# Prerequisites on the server:
#   1. Docker + Docker Compose plugin installed and running
#   2. .env file present in the same directory as this script
#      (copy .env.example → .env and fill in all values)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

ENV_FILE=".env"

# ── Validate .env exists ──────────────────────────────────────────────────────
if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Copy .env.example to .env and fill in the values."
  exit 1
fi

echo "──────────────────────────────────────────"
echo " Building image..."
echo "──────────────────────────────────────────"
docker compose build --no-cache

echo ""
echo "──────────────────────────────────────────"
echo " Restarting container..."
echo "──────────────────────────────────────────"
docker compose down
docker compose up -d

echo ""
echo "✔  Container started: http://localhost:3709"
echo "   Logs: docker compose logs -f ksv-app"
