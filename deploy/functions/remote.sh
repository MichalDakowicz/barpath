#!/usr/bin/env bash
# Runs on the home server after the function files are copied (see deploy.ps1).
# Makes sure the functions container gets LLM_KEY_SECRET (never printed) and LLM_PRIVATE_ORIGINS, and
# that the runtime lets a coach turn on Claude finish.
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

# A turn on Claude can take 5.5 minutes. The runtime gives a worker new requests until half its time is
# up, so it needs twice that and a margin, and by default it stops one after 2 seconds of CPU.
router=volumes/functions/main/index.ts
if ! grep -q 'cpuTimeHardLimitMs' "$router"; then
  cp "$router" "$router.before-claude"
  sed -i \
    -e 's/^\( *const workerTimeoutMs = \)400_000$/\1720_000/' \
    -e 's/^\( *\)workerTimeoutMs,$/&\n\1cpuTimeSoftLimitMs: 10_000,\n\1cpuTimeHardLimitMs: 20_000,/' "$router"
fi
if ! grep -q 'const workerTimeoutMs = 720_000' "$router" || ! grep -q '^ *cpuTimeHardLimitMs: 20_000,$' "$router"; then
  echo "Could not raise the worker limits in $router (it no longer looks as expected). Set workerTimeoutMs to 720_000,"
  echo "add cpuTimeSoftLimitMs: 10_000 and cpuTimeHardLimitMs: 20_000 next to it in userWorkers.create, then deploy again."
  exit 4
fi

if ! docker exec sb-barpath-edge-functions sh -c '[ -n "$LLM_KEY_SECRET" ] && [ -n "$LLM_PRIVATE_ORIGINS" ]'; then
  docker compose up -d functions
fi
# The runtime keeps the code it first loaded for each function, so new files only take effect after a restart.
docker restart sb-barpath-edge-functions >/dev/null
echo "Functions ready."
