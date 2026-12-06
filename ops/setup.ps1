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

function Fail($msg) { Write-Host "FAIL: $msg"; exit 1 }
function Get-PythonProblem($out, $offline) {
  # $out is the output of: python -c "import sys,struct;print(sys.version_info[0],sys.version_info[1],struct.calcsize('P')*8)"
  if ("$out".Trim() -notmatch '^(\d+) (\d+) (\d+)$') { return "Could not read the Python version (got '$out'). Install Python 3.13 x64 from python.org" }
  $maj = [int]$Matches[1]; $min = [int]$Matches[2]; $bits = [int]$Matches[3]
  if ($bits -ne 64) { return "Python $maj.$min is $bits-bit; install Python 3.13 x64 (64-bit) from python.org" }
  if ($offline) { if ($maj -ne 3 -or $min -ne 13) { return "Python $maj.$min found; the offline kit needs exactly Python 3.13 x64 (install it from python.org)" } }
  elseif ($maj -ne 3 -or $min -lt 11 -or $min -gt 13) { return "Python $maj.$min found; this project needs Python 3.11 to 3.13 x64 (install Python 3.13 x64 from python.org)" }
  return $null
}
function Get-NodeProblem($ver) {
  # Vite 8 in frontend\package-lock.json: engines node ^20.19.0 || >=22.12.0
  if ("$ver".Trim() -notmatch '^v?(\d+)\.(\d+)\.(\d+)') { return "Could not read the Node version (got '$ver'); install Node 22 LTS" }
  $maj = [int]$Matches[1]; $min = [int]$Matches[2]
  $ok = ($maj -eq 20 -and $min -ge 19) -or ($maj -eq 22 -and $min -ge 12) -or ($maj -gt 22)
  if ($ok) { return $null }
  return "Node $("$ver".Trim() -replace '^v','') found; Vite needs Node 20.19+ or 22.12+ (install Node 22 LTS)"
}
foreach ($tool in 'python', 'node', 'npm') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    if ($tool -eq 'python') { Fail 'Python not installed. Install Python 3.13 x64 from python.org (tick "Add python.exe to PATH")' }
    Fail "$tool is not on PATH (install Node 22 LTS from nodejs.org)"
  }
}
$pyExe = (Get-Command python -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if ($pyExe -like '*\Microsoft\WindowsApps\*') { Fail 'Python not installed (Microsoft Store stub found). Install Python 3.13 x64 from python.org and turn off App execution aliases for python.exe' }
$pyOut = $null
try { $pyOut = (& python -c "import sys,struct;print(sys.version_info[0],sys.version_info[1],struct.calcsize('P')*8)") -join '' } catch { Fail "python could not run ($($_.Exception.Message)). Reinstall Python 3.13 x64 from python.org" }
$pyProblem = Get-PythonProblem $pyOut $Offline
if ($pyProblem) { Fail $pyProblem }
$nodeOut = $null
try { $nodeOut = (& node --version) -join '' } catch { Fail "node could not run ($($_.Exception.Message)). Reinstall Node 22 LTS from nodejs.org" }
$nodeProblem = Get-NodeProblem $nodeOut
if ($nodeProblem) { Fail $nodeProblem }
Write-Host "$(if ($DryRun) { '[dry-run] ' })Preflight OK: Python $($pyOut.Trim() -replace '^(\d+) (\d+) .*','$1.$2') x64, Node $($nodeOut.Trim() -replace '^v','')"

if ($Offline) {
  if (-not $Kit) { $Kit = Join-Path (Split-Path -Parent $root) 'sewa-kit' }
  foreach ($need in 'wheels', 'frontend-node_modules.tgz') { if (-not (Test-Path (Join-Path $Kit $need))) { Write-Host "MISSING in kit ${Kit}: $need (make it with ops\make-kit.ps1)"; exit 1 } }
  $kitPy = (Get-Content (Join-Path $Kit 'kit.txt') -ErrorAction SilentlyContinue | Select-String '^python=').Line -replace '^python=', ''
  $havePy = ($pyOut.Trim() -replace '^(\d+) (\d+) .*', '$1.$2')
  if ($kitPy -and $havePy -ne $kitPy) { Fail "the kit's wheels are for Python $kitPy, this laptop has $havePy. Install Python $kitPy x64 from python.org" }
  Write-Host "Offline install from kit: $Kit"
}
if (-not (Test-Path $py)) { Step 'Create .venv' { python -m venv (Join-Path $root '.venv'); if ($LASTEXITCODE) { Fail "python -m venv failed (exit $LASTEXITCODE). Reinstall Python 3.13 x64 from python.org with the venv/pip option ticked" } } } else { Write-Host '.venv exists - reusing' }
if ($Offline) { Step 'pip install from the kit wheelhouse (no index)' { & $py -m pip install -q --no-index --find-links (Join-Path $Kit 'wheels') -r (Join-Path $root 'backend\requirements.txt'); if ($LASTEXITCODE) { Fail 'pip install from the kit wheelhouse failed. Check the kit matches this Python (3.13 x64)' } } }
else { Step 'pip install -r backend\requirements.txt' { & $py -m pip install -q -r (Join-Path $root 'backend\requirements.txt'); if ($LASTEXITCODE) { Fail 'pip install -r backend\requirements.txt failed. Check the internet connection and that Python is 3.11-3.13 x64' } } }
if ($SkipFrontend) { Write-Host 'Skipping frontend (-SkipFrontend)' }
elseif (Test-Path (Join-Path $root 'frontend\node_modules')) { Write-Host 'frontend\node_modules exists (folder or junction) - not reinstalling' }
elseif ($Offline) { Step 'Unpack frontend\node_modules from the kit' { & (Join-Path $env:SystemRoot 'System32\tar.exe') -xzf (Join-Path $Kit 'frontend-node_modules.tgz') -C (Join-Path $root 'frontend'); if ($LASTEXITCODE) { exit $LASTEXITCODE } } }
else { Step 'npm ci in frontend' { Push-Location (Join-Path $root 'frontend'); try { npm ci } finally { Pop-Location } } }
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { Step 'Copy .env.example to .env' { Copy-Item (Join-Path $root '.env.example') $envFile } } else { Write-Host '.env exists - left unchanged' }
Write-Host ''
Write-Host 'Done. Start everything with: powershell -ExecutionPolicy Bypass -File ops\start.ps1   (backend :8010, site :5173)'
