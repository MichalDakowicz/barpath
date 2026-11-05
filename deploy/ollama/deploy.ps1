# Publish the Ollama proxy for the Edge Functions to the home server.
# Usage, from the repo root: powershell -File deploy/ollama/deploy.ps1
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")

$server = "michu@192.168.100.6"
$dir = "barpath-ollama"

function Run([string]$exe, [string[]]$params) {
  & $exe @params
  if ($LASTEXITCODE -ne 0) { throw "$exe failed (exit $LASTEXITCODE)" }
}

Run ssh @($server, "mkdir -p ~/$dir")
Run scp @("-q", "deploy/ollama/nginx.conf", "deploy/ollama/compose.yml", "${server}:~/$dir/")
Run ssh @($server, "cd ~/$dir && docker compose up -d && docker exec barpath-ollama-proxy nginx -s reload")
Write-Host "Proxy up on 172.28.0.1:11435 (Barpath Docker network only)."
