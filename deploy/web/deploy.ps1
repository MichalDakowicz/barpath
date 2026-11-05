# Build the web app and publish it to the home server. Needs apps/web/.env.local filled in.
# Usage, from the repo root: pnpm deploy:web
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")

$server = "michu@192.168.100.6"
$dir = "barpath-web"

function Run([string]$exe, [string[]]$params) {
  & $exe @params
  if ($LASTEXITCODE -ne 0) { throw "$exe failed (exit $LASTEXITCODE)" }
}

Run pnpm @("--filter", "@barpath/web", "build")
Run ssh @($server, "rm -rf ~/$dir/dist.new && mkdir -p ~/$dir/dist.new")
Run scp @("-q", "deploy/web/nginx.conf", "deploy/web/compose.yml", "${server}:~/$dir/")
Run scp @("-q", "-r", "apps/web/dist/*", "${server}:~/$dir/dist.new/")
# Swap in the new build in one move, so the site never serves a half-copied folder.
Run ssh @($server, "cd ~/$dir && rm -rf dist.old && { [ -d dist ] && mv dist dist.old || true; } && mv dist.new dist && docker compose up -d && docker exec barpath-web nginx -s reload")
Write-Host "Deployed. Check https://barpath.dakowicz.xyz"
