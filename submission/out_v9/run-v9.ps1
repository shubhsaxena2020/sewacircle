# v9 run: bounded wait for the shared e2e lock, replay-mode servers on 8075/5235, capture, captions, encode. Local only, nothing is uploaded.
# Usage: powershell -File submission/out_v9/run-v9.ps1 -App <worktree of origin/main>   (output: C:\Users\shubh\Projects\_sewa_video_v9)
param([Parameter(Mandatory)][string]$App, [string]$Work = 'C:\Users\shubh\Projects\_sewa_video_v9')
$ErrorActionPreference = 'Stop'
$me = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$lock = 'C:\Users\shubh\Projects\_sewa_e2e.lock'
$py = 'C:\Users\shubh\Projects\sewacircle\.venv\Scripts\python.exe'
New-Item -ItemType Directory -Force "$Work\raw" | Out-Null
$log = Join-Path $Work 'run.log'
function L($m) { ('{0} {1}' -f (Get-Date -Format 'HH:mm:ss'), $m) | Add-Content $log -ErrorAction SilentlyContinue }
function Cpu { $s = (Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 2 -MaxSamples 3).CounterSamples; [math]::Round(($s | Measure-Object CookedValue -Average).Average, 1) }
$have = $false; $pids = @(); $t0 = Get-Date
try {
  for ($i = 1; $i -le 45; $i++) {
    $cpu = Cpu
    if ($cpu -lt 55) {
      try { New-Item -ItemType Directory -Path $lock -ErrorAction Stop | Out-Null; $have = $true } catch { $have = $false }   # atomic; fails if it exists
    }
    L "check $i cpu=$cpu lock_taken=$have"
    if ($have) { break }
    Start-Sleep -Seconds 120
  }
  if (-not $have) { L 'NO LOCK after 90 min'; exit 3 }
  Set-Content -Path (Join-Path $lock 'owner.txt') -Value "video-v9 $PID"
  L ("lock acquired after {0:n1} min" -f ((Get-Date) - $t0).TotalMinutes)
  $dataDir = Join-Path $env:TEMP 'sewa-v9-state'
  if (Test-Path $dataDir) { Remove-Item $dataDir -Recurse -Force }
  New-Item -ItemType Directory $dataDir | Out-Null
  $env:SEWA_LLM_MODE = 'replay'; $env:SEWA_API_PORT = '8075'; $env:SEWA_DATA_DIR = $dataDir
  $be = Start-Process $py -ArgumentList '-m', 'uvicorn', 'app.main:app', '--port', '8075' -WorkingDirectory "$App\backend" -PassThru -WindowStyle Hidden -RedirectStandardOutput "$Work\uvicorn.out.log" -RedirectStandardError "$Work\uvicorn.err.log"
  $pids += $be.Id; $be.PriorityClass = 'BelowNormal'
  $fe = Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js', '--config', 'vite.video.config.ts', '--port', '5235', '--strictPort' -WorkingDirectory "$App\frontend" -PassThru -WindowStyle Hidden -RedirectStandardOutput "$Work\vite.out.log" -RedirectStandardError "$Work\vite.err.log"
  $pids += $fe.Id; $fe.PriorityClass = 'BelowNormal'
  L "servers pids $($pids -join ',')"
  foreach ($u in 'http://127.0.0.1:8075/api/health', 'http://localhost:5235/') {
    $ok = $false; for ($k = 0; $k -lt 120; $k++) { try { Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 3 | Out-Null; $ok = $true; break } catch { Start-Sleep 1 } }
    if (-not $ok) { throw "server not up: $u" }
  }
  foreach ($pt in 8075, 5235) { foreach ($c in (Get-NetTCPConnection -LocalPort $pt -State Listen -ErrorAction SilentlyContinue)) { if ($pids -notcontains $c.OwningProcess) { $pids += $c.OwningProcess } } }; L "pids incl. listeners: $($pids -join ',')"
  $env:BASE_URL = 'http://localhost:5235'; $env:API_URL = 'http://127.0.0.1:8075'; $env:DEMO_GPU = '1'; $env:SELFTEST_JSON = "$App\ops\scam-ai-selftest.json"; $env:OUT_DIR = "$Work\raw"
  $cap = Start-Process node -ArgumentList 'scripts/record-submission.mjs' -WorkingDirectory "$me\frontend" -PassThru -WindowStyle Hidden -RedirectStandardOutput "$Work\capture.out.log" -RedirectStandardError "$Work\capture.err.log"
  $cap.PriorityClass = 'BelowNormal'; $pids += $cap.Id
  $hot = 0
  while (-not $cap.HasExited) { Start-Sleep 10; $c = Cpu; if ($c -gt 75) { $hot += 1 } else { $hot = 0 }; if ($hot -ge 2) { L "CPU $c >75 sustained (reported)"; $hot = 0 } }
  $cap.WaitForExit()
  L "capture exit $($cap.ExitCode)"
  if ($cap.ExitCode -ne 0) { throw 'capture failed' }
  foreach ($x in $pids) { Stop-Process -Id $x -ErrorAction SilentlyContinue }
  $pids = @()
  Push-Location $me
  $env:V9_DIR = $Work
  node submission/out_v9/make-captions.mjs 2>&1 | Add-Content $log
  powershell -NoProfile -File submission/out_v9/encode.ps1 2>&1 | Add-Content $log
  L "encode exit $LASTEXITCODE"
  Pop-Location
  L 'DONE'
} catch { L "ERROR $($_.Exception.Message)" }
finally {
  foreach ($x in $pids) { Stop-Process -Id $x -ErrorAction SilentlyContinue }
  if ($have) {
    $o = Join-Path $lock 'owner.txt'
    if ((Test-Path $o) -and ((Get-Content $o) -match " $PID$")) { Remove-Item $o; Remove-Item $lock; L 'lock released' }
  }
}


