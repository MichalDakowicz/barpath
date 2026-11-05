#!/usr/bin/env bash
# Runs on the home server after the function files are copied (see deploy.ps1).
# Makes sure the functions container gets LLM_KEY_SECRET, without ever printing it.
set -euo pipefail
cd ~/supabase-hosting/projects/barpath

if ! grep -q '^ *LLM_KEY_SECRET:' docker-compose.yml; then
  cp docker-compose.yml docker-compose.yml.before-llm
  sed -i 's|^\( *\)VERIFY_JWT: .*|&\n\1LLM_KEY_SECRET: ${LLM_KEY_SECRET:-}|' docker-compose.yml
fi

if ! grep -q '^LLM_KEY_SECRET=.' .env; then
  echo "LLM_KEY_SECRET is not set. It encrypts users' LLM keys: 32 random bytes, base64. Create it once, then deploy again:"
  echo '  echo "LLM_KEY_SECRET=$(openssl rand -base64 32)" >> ~/supabase-hosting/projects/barpath/.env'
  echo "Keep a copy somewhere safe: without it, saved keys cannot be decrypted."
  exit 3
fi

if ! docker exec sb-barpath-edge-functions sh -c '[ -n "$LLM_KEY_SECRET" ]'; then
  docker compose up -d functions
fi
echo "Functions ready."
