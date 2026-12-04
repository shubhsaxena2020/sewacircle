# Start backend (:8010) + Vite site (:5173) together. Usage: powershell -ExecutionPolicy Bypass -File ops\start.ps1 [-ApiPort 8010] [-DryRun]
# Loads .env (non-empty KEY=VALUE lines) into the environment; values are never printed. Ctrl+C stops both.
param([int]$ApiPort = 0, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
$loaded = @()
if (Test-Path $envFile) {
  foreach ($line in Get-Content $envFile) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
      $k = $Matches[1]; $v = ($Matches[2] -replace '(^|\s+)#.*$', '').Trim().Trim('"').Trim("'")
      if ($v -ne '') { Set-Item -Path "Env:$k" -Value $v; $loaded += $k }
    }
  }
}
if ($ApiPort -gt 0) { $env:SEWA_API_PORT = "$ApiPort" }
if (-not $env:SEWA_API_PORT) { $env:SEWA_API_PORT = '8010' }
if (-not $env:SEWA_LLM_MODE) { $env:SEWA_LLM_MODE = 'replay' }
$py = Join-Path $root '.venv\Scripts\python.exe'
Write-Host "Loaded from .env: $($loaded -join ', ')"
Write-Host "Backend :$($env:SEWA_API_PORT)  Site :5173  LLM provider: $(if ($env:LLM_PROVIDER) { $env:LLM_PROVIDER } else { 'gateway' })  mode: $($env:SEWA_LLM_MODE)"
if ($DryRun) { Write-Host "[dry-run] would run: $py -m uvicorn app.main:app --port $($env:SEWA_API_PORT) (in backend), then npm run dev (in frontend)"; exit 0 }
if (-not (Test-Path $py)) { Write-Host 'No .venv - run ops\setup.ps1 first'; exit 1 }
$be = Start-Process -FilePath $py -ArgumentList '-m', 'uvicorn', 'app.main:app', '--port', $env:SEWA_API_PORT -WorkingDirectory (Join-Path $root 'backend') -PassThru -NoNewWindow
try { Push-Location (Join-Path $root 'frontend'); npm run dev } finally { Pop-Location; if ($be -and -not $be.HasExited) { Stop-Process -Id $be.Id -Force } }
