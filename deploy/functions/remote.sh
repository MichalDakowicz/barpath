#!/usr/bin/env bash
# Runs on the home server after the function files are copied (see deploy.ps1).
# Makes sure the functions container gets LLM_KEY_SECRET (never printed) and LLM_PRIVATE_ORIGINS.
set -euo pipefail
cd ~/supabase-hosting/projects/barpath

if ! grep -q '^ *LLM_KEY_SECRET:' docker-compose.yml; then
  cp docker-compose.yml docker-compose.yml.before-llm
  sed -i 's|^\( *\)VERIFY_JWT: .*|&\n\1LLM_KEY_SECRET: ${LLM_KEY_SECRET:-}|' docker-compose.yml
fi

# The home server's Ollama (deploy/ollama) is plain http on the Barpath network's gateway. It is
# the only non-public origin llm-key will call. Not a secret.
if ! grep -q '^ *LLM_PRIVATE_ORIGINS:' docker-compose.yml; then
  sed -i 's|^\( *\)LLM_KEY_SECRET: .*|&\n\1LLM_PRIVATE_ORIGINS: ${LLM_PRIVATE_ORIGINS:-}|' docker-compose.yml
fi
grep -q '^LLM_PRIVATE_ORIGINS=' .env || echo 'LLM_PRIVATE_ORIGINS=http://172.28.0.1:11435' >> .env

if ! grep -q '^LLM_KEY_SECRET=.' .env; then
  echo "LLM_KEY_SECRET is not set. It encrypts users' LLM keys: 32 random bytes, base64. Create it once, then deploy again:"
  echo '  echo "LLM_KEY_SECRET=$(openssl rand -base64 32)" >> ~/supabase-hosting/projects/barpath/.env'
  echo "Keep a copy somewhere safe: without it, saved keys cannot be decrypted."
  exit 3
fi

if ! docker exec sb-barpath-edge-functions sh -c '[ -n "$LLM_KEY_SECRET" ] && [ -n "$LLM_PRIVATE_ORIGINS" ]'; then
  docker compose up -d functions
fi
# The runtime keeps the code it first loaded for each function, so new files only take effect after a restart.
docker restart sb-barpath-edge-functions >/dev/null
echo "Functions ready."
