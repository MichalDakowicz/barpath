# Publish the Edge Functions to the home server's functions folder.
# Usage, from the repo root: pnpm deploy:functions
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")

$server = "michu@192.168.100.6"
$target = "~/supabase-hosting/projects/barpath/volumes/functions"

function Run([string]$exe, [string[]]$params) {
  & $exe @params
  if ($LASTEXITCODE -ne 0) { throw "$exe failed (exit $LASTEXITCODE)" }
}

Run node @("supabase/scripts/build-core.mjs")
Run ssh @($server, "mkdir -p $target")
Run scp @("-q", "-r", "supabase/functions/_shared", "supabase/functions/llm-key", "supabase/functions/coach", "supabase/functions/mcp", "${server}:$target/")
Run ssh @($server, "rm -f $target/_shared/*.test.ts")
Run scp @("-q", "deploy/functions/remote.sh", "${server}:~/barpath-functions-remote.sh")
Run ssh @($server, "bash ~/barpath-functions-remote.sh")
