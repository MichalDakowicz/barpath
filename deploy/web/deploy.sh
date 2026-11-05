#!/usr/bin/env bash
# Build the web app and publish it to the home server. Needs apps/web/.env.local filled in.
# Usage: bash deploy/web/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=michu@192.168.100.6
DIR=barpath-web

pnpm --filter @barpath/web build
ssh "$HOST" "mkdir -p ~/$DIR/dist.new"
scp -q deploy/web/nginx.conf deploy/web/compose.yml "$HOST:~/$DIR/"
scp -qr apps/web/dist/. "$HOST:~/$DIR/dist.new/"
# Swap in the new build in one move, so the site never serves a half-copied folder.
ssh "$HOST" "cd ~/$DIR && rm -rf dist.old && { [ -d dist ] && mv dist dist.old || true; } && mv dist.new dist && docker compose up -d && docker exec barpath-web nginx -s reload"
echo "Deployed. Check https://barpath.dakowicz.xyz"
