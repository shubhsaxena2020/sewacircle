# One-command setup for a fresh Windows laptop. Run from anywhere:
#   powershell -ExecutionPolicy Bypass -File ops\setup.ps1 [-DryRun] [-SkipFrontend]
# Creates .venv, installs backend deps, installs frontend deps (only if frontend\node_modules is missing - an existing
# folder or junction is never touched), copies .env.example to .env if missing. -DryRun prints the plan and changes nothing.
param([switch]$DryRun, [switch]$SkipFrontend)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$py = Join-Path $root '.venv\Scripts\python.exe'
function Step($msg, [scriptblock]$do) { if ($DryRun) { Write-Host "[dry-run] $msg" } else { Write-Host $msg; & $do } }

foreach ($tool in 'python', 'node', 'npm') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { Write-Host "MISSING: $tool is not on PATH (install Python 3.11+ and Node 20+)"; if (-not $DryRun) { exit 1 } }
}
if (-not (Test-Path $py)) { Step 'Create .venv' { python -m venv (Join-Path $root '.venv') } } else { Write-Host '.venv exists - reusing' }
Step 'pip install -r backend\requirements.txt' { & $py -m pip install -q -r (Join-Path $root 'backend\requirements.txt') }
if ($SkipFrontend) { Write-Host 'Skipping frontend (-SkipFrontend)' }
elseif (Test-Path (Join-Path $root 'frontend\node_modules')) { Write-Host 'frontend\node_modules exists (folder or junction) - not reinstalling' }
else { Step 'npm ci in frontend' { Push-Location (Join-Path $root 'frontend'); try { npm ci } finally { Pop-Location } } }
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { Step 'Copy .env.example to .env' { Copy-Item (Join-Path $root '.env.example') $envFile } } else { Write-Host '.env exists - left unchanged' }
Write-Host ''
Write-Host 'Done. Start everything with: powershell -ExecutionPolicy Bypass -File ops\start.ps1   (backend :8010, site :5173)'
