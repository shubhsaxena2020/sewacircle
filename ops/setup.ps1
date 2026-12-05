# One-command setup for a fresh Windows laptop. Run from anywhere:
#   powershell -ExecutionPolicy Bypass -File ops\setup.ps1 [-DryRun] [-SkipFrontend] [-Offline -Kit <folder>]
# -Offline installs from the USB kit made by ops\make-kit.ps1 (no network): Python wheels from <Kit>\wheels and frontend\node_modules
# from <Kit>\frontend-node_modules.tgz. The kit is built for Windows x64 and the Python minor version recorded in <Kit>\kit.txt.
# Creates .venv, installs backend deps, installs frontend deps (only if frontend\node_modules is missing - an existing
# folder or junction is never touched), copies .env.example to .env if missing. -DryRun prints the plan and changes nothing.
param([switch]$DryRun, [switch]$SkipFrontend, [switch]$Offline, [string]$Kit = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$py = Join-Path $root '.venv\Scripts\python.exe'
function Step($msg, [scriptblock]$do) { if ($DryRun) { Write-Host "[dry-run] $msg" } else { Write-Host $msg; & $do } }

if ($Offline) {
  if (-not $Kit) { $Kit = Join-Path (Split-Path -Parent $root) 'sewa-kit' }
  foreach ($need in 'wheels', 'frontend-node_modules.tgz') { if (-not (Test-Path (Join-Path $Kit $need))) { Write-Host "MISSING in kit ${Kit}: $need (make it with ops\make-kit.ps1)"; exit 1 } }
  $kitPy = (Get-Content (Join-Path $Kit 'kit.txt') -ErrorAction SilentlyContinue | Select-String '^python=').Line -replace '^python=', ''
  $havePy = (& python -c "import sys; print('%d.%d' % sys.version_info[:2])")
  if ($kitPy -and $havePy -ne $kitPy) { Write-Host "WARNING: the kit's wheels are for Python $kitPy, this laptop has $havePy. pip may refuse them; install Python $kitPy." }
  Write-Host "Offline install from kit: $Kit"
}
foreach ($tool in 'python', 'node', 'npm') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { Write-Host "MISSING: $tool is not on PATH (install Python 3.11+ and Node 20+)"; if (-not $DryRun) { exit 1 } }
}
if (-not (Test-Path $py)) { Step 'Create .venv' { python -m venv (Join-Path $root '.venv') } } else { Write-Host '.venv exists - reusing' }
if ($Offline) { Step 'pip install from the kit wheelhouse (no index)' { & $py -m pip install -q --no-index --find-links (Join-Path $Kit 'wheels') -r (Join-Path $root 'backend\requirements.txt'); if ($LASTEXITCODE) { exit $LASTEXITCODE } } }
else { Step 'pip install -r backend\requirements.txt' { & $py -m pip install -q -r (Join-Path $root 'backend\requirements.txt') } }
if ($SkipFrontend) { Write-Host 'Skipping frontend (-SkipFrontend)' }
elseif (Test-Path (Join-Path $root 'frontend\node_modules')) { Write-Host 'frontend\node_modules exists (folder or junction) - not reinstalling' }
elseif ($Offline) { Step 'Unpack frontend\node_modules from the kit' { & (Join-Path $env:SystemRoot 'System32\tar.exe') -xzf (Join-Path $Kit 'frontend-node_modules.tgz') -C (Join-Path $root 'frontend'); if ($LASTEXITCODE) { exit $LASTEXITCODE } } }
else { Step 'npm ci in frontend' { Push-Location (Join-Path $root 'frontend'); try { npm ci } finally { Pop-Location } } }
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { Step 'Copy .env.example to .env' { Copy-Item (Join-Path $root '.env.example') $envFile } } else { Write-Host '.env exists - left unchanged' }
Write-Host ''
Write-Host 'Done. Start everything with: powershell -ExecutionPolicy Bypass -File ops\start.ps1   (backend :8010, site :5173)'
