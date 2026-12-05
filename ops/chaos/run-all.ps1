# Runs the flaky-model rehearsal for a list of fault modes under ONE hold of the shared lock C:\Users\shubh\Projects\_sewa_e2e.lock
# (mkdir; owner.txt; released in finally). Usage: powershell -File ops\chaos\run-all.ps1 -Modes latency5,fail50,hang100 [-CapMs 45000]
# Needs ops\chaos\fault_proxy.py running on 20199 and NINEROUTER_API_KEY in the user environment (read here, never printed).
param([string[]]$Modes = @('latency5','latency10','latency30','fail50','fail100','hang30','hang100','outage'), [int]$CapMs = 45000)
$lock = 'C:\Users\shubh\Projects\_sewa_e2e.lock'
$front = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'frontend'
# Courtesy: only take the lock after it has been free for 90 s in a row, so a queued gate from another session gets it first.
$freeSince = $null
while ($true) { if (Test-Path $lock) { $freeSince = $null; Write-Host 'lock held, waiting 15 s'; Start-Sleep 15; continue } if (-not $freeSince) { $freeSince = Get-Date } if (((Get-Date) - $freeSince).TotalSeconds -lt 90) { Start-Sleep 5; continue } break }
while ($true) { try { New-Item -ItemType Directory -Path $lock -ErrorAction Stop | Out-Null; break } catch { Write-Host 'lock held, waiting 20 s'; Start-Sleep 20 } }
try {
  "branch test/flaky-model (sewacircle-chaos) run-all.ps1 pid $PID; releases on finish" | Set-Content (Join-Path $lock 'owner.txt')
  $env:NINEROUTER_API_KEY = [Environment]::GetEnvironmentVariable('NINEROUTER_API_KEY', 'User'); $env:LOCK_HELD = '1'; $env:CAP_MS = "$CapMs"; $env:NONCE = '1'
  Set-Location $front
  foreach ($m in $Modes) { $env:MODE = $m; Write-Host "=== $m $(Get-Date -f HH:mm:ss)"; & node scripts/e2e-flaky-model.mjs }
} finally { Remove-Item -Recurse -Force $lock -ErrorAction SilentlyContinue }
