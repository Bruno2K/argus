# Run from the extracted candidate, with a trusted snapshot and independently kept fingerprint.
param(
  [Parameter(Mandatory=$true)][string]$Snapshot,
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$Fingerprint
)
$ErrorActionPreference = 'Stop'
$path = (Resolve-Path -LiteralPath $Snapshot).Path
if (!(Test-Path -LiteralPath (Join-Path $path 'manifest.json'))) { throw 'Missing manifest' }
$name = 'argus-recovery-' + [guid]::NewGuid().ToString('N').Substring(0,12)
function Invoke-ArgusCompose {
    & docker compose -p $name @args
    if ($LASTEXITCODE -ne 0) { throw "Failed in isolated project $name. Keep the original untouched." }
}
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    if (!(Test-Path -LiteralPath '.env')) { throw 'Run from a configured M3 folder.' }
    Write-Host "New isolated project $name"
    Invoke-ArgusCompose config --quiet
    Invoke-ArgusCompose build api
    Invoke-ArgusCompose run --rm --no-deps -v "${path}:/copy:ro" api node scripts/snapshot.cjs verify /copy $Fingerprint
    Invoke-ArgusCompose up -d --wait --wait-timeout 180 db objects
    Invoke-ArgusCompose run --rm --no-deps -v "${path}:/copy:ro" -e ARGUS_EMPTY_RESTORE=YES api node scripts/snapshot.cjs restore /copy $Fingerprint
    Write-Host "Restore verified inside $name. No host ports published."
} finally {
    Write-Host "To stop this copy and retain its volumes, run docker compose -p $name stop"
    Pop-Location
}
