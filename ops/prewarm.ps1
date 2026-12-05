# Pre-warm the AI answer cache with the exact demo inputs (ops\demo-inputs.json) through the running backend.
# Usage: powershell -ExecutionPolicy Bypass -File ops\prewarm.ps1 [-Api http://127.0.0.1:8010] [-Reset] [-LiveProbe] [-JsonOut file]
# Starts nothing: the backend must already be running (ops\start.ps1) with SEWA_LLM_MODE=record. Safe to run twice. See docs\HACKDAY.md.
param([string]$Api = '', [switch]$Reset, [switch]$LiveProbe, [string]$JsonOut = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$py = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { $py = 'python' }
if (-not $Api) {
  $port = '8010'
  $envFile = Join-Path $root '.env'
  if ($env:SEWA_API_PORT) { $port = $env:SEWA_API_PORT }
  elseif (Test-Path $envFile) { $m = Select-String -Path $envFile -Pattern '^\s*SEWA_API_PORT\s*=\s*(\d+)' | Select-Object -First 1; if ($m) { $port = $m.Matches[0].Groups[1].Value } }
  $Api = "http://127.0.0.1:$port"
}
$argv = @((Join-Path $PSScriptRoot 'prewarm.py'), '--api', $Api)
if ($Reset) { $argv += '--reset' }
if ($LiveProbe) { $argv += '--live-probe' }
if ($JsonOut) { $argv += '--json-out', $JsonOut }
& $py -X utf8 @argv
exit $LASTEXITCODE
