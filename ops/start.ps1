# Start backend (:8010) + Vite site (:5173) together. Usage: powershell -ExecutionPolicy Bypass -File ops\start.ps1 [-ApiPort 8010] [-DryRun] [-Lan] [-Stage]
# Loads .env (non-empty KEY=VALUE lines) into the environment; values are never printed. Ctrl+C stops both.
# -Lan: let a phone on the same Wi-Fi/hotspot open the site. Detects this laptop's LAN IPv4, sets PUBLIC_BASE_URL=http://<ip>:5173 (used for the
# passport QR and verify link) and makes vite listen on 0.0.0.0. Windows Firewall may ask once to allow node.exe: allow it on Private networks.
# -Stage: one command for going on stage. Implies -Lan; forces SEWA_LLM_MODE=record and SEWA_PORTAL_LLM=1 for this run only (.env is not edited; a
# conflicting .env value is printed). Once the backend is up it runs: scam-AI self-test, prewarm against the live model (ops\prewarm.ps1 -LiveProbe),
# then POST /api/demo/reset (state only; the AI answer cache stays warm), and prints a green/red checklist. Any red check stops everything, exit 1.
param([int]$ApiPort = 0, [switch]$DryRun, [switch]$Lan, [switch]$Stage)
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
$stageNotes = @()
if ($Stage) {
  $Lan = $true
  foreach ($k in 'SEWA_LLM_MODE', 'SEWA_PORTAL_LLM') {
    $want = @{ SEWA_LLM_MODE = 'record'; SEWA_PORTAL_LLM = '1' }[$k]
    $have = [Environment]::GetEnvironmentVariable($k)
    if ($have -and $have -ne $want) { $stageNotes += "$k=$have is set (.env or shell); -Stage overrides it to $want for this run only. .env is not changed." }
    Set-Item -Path "Env:$k" -Value $want
  }
  if ($env:SEWA_SCAM_AI -match '^(off|0|false|no)$') { $stageNotes += "SEWA_SCAM_AI=$($env:SEWA_SCAM_AI) is set: the scam-AI self-test will fail. Not overridden: remove it from .env." }
}
if ($ApiPort -gt 0) { $env:SEWA_API_PORT = "$ApiPort" }
if (-not $env:SEWA_API_PORT) { $env:SEWA_API_PORT = '8010' }
if (-not $env:SEWA_LLM_MODE) { $env:SEWA_LLM_MODE = 'replay' }
$sitePort = 5173
function Get-LanIPv4 {
  # Wi-Fi/hotspot (or any physical NIC) that is Up and has a default gateway; virtual adapters are skipped.
  $virtual = 'vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth|TAP-|Tailscale|ZeroTier|Docker|Host-Only|Npcap'
  $cands = @(Get-NetIPConfiguration | Where-Object {
      $_.IPv4DefaultGateway -and $_.IPv4Address -and $_.NetAdapter.Status -eq 'Up' -and
      ($_.InterfaceAlias -notmatch $virtual) -and ($_.InterfaceDescription -notmatch $virtual) -and
      ($_.IPv4Address[0].IPAddress -notlike '169.254.*') })
  if (-not $cands) { return $null }
  $wifi = @($cands | Where-Object { $_.NetAdapter.PhysicalMediaType -match '802\.11|Native 802' -or $_.InterfaceAlias -match 'Wi-?Fi|Wireless|WLAN' })
  $pick = if ($wifi) { $wifi[0] } else { $cands | Sort-Object { $_.IPv4DefaultGateway.NextHop } | Select-Object -First 1 }
  return $pick.IPv4Address[0].IPAddress
}
$lanIp = $null
if ($Lan) {
  $lanIp = Get-LanIPv4
  if (-not $lanIp) { Write-Host 'Could not find a Wi-Fi/hotspot IPv4 address with a default gateway. Join the Wi-Fi or hotspot first.'; exit 1 }
  $env:PUBLIC_BASE_URL = "http://${lanIp}:$sitePort"
  # Anyone on the venue Wi-Fi can reach the backend through the site, and the demo role is only a header, so POST /api/demo/reset
  # needs an operator token on a LAN run (backend: _require_reset_token). One random token per run, unless one is already set;
  # the backend, prewarm.py and this script's own reset get it from the environment. It is never printed.
  if (-not $env:SEWA_OPERATOR_TOKEN) { $env:SEWA_OPERATOR_TOKEN = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }
}
$py = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $envFile) -and $env:SEWA_LLM_MODE -eq 'replay') { Write-Host 'No .env: running in replay mode (saved AI answers only)' }
Write-Host "Loaded from .env: $($loaded -join ', ')"
Write-Host "Backend :$($env:SEWA_API_PORT)  Site :5173  LLM provider: $(if ($env:LLM_PROVIDER) { $env:LLM_PROVIDER } else { 'gateway' })  mode: $($env:SEWA_LLM_MODE)"
if ($Lan) {
  Write-Host ''
  Write-Host "  Phone URL: $($env:PUBLIC_BASE_URL)   (phone must be on the same Wi-Fi/hotspot)" -ForegroundColor Green
  Write-Host '  Windows Firewall may prompt once for node.exe / python.exe: click Allow (Private networks).'
  Write-Host '  Demo reset is locked to this run''s operator token (other devices on the Wi-Fi cannot reset the demo). To reset by hand, set SEWA_OPERATOR_TOKEN yourself before starting and send it as the X-Operator-Token header.'
  Write-Host ''
}
foreach ($n in $stageNotes) { Write-Host "NOTE: $n" -ForegroundColor Yellow }
function Test-PortsFree([bool]$dry) {
  # 8010 (backend) and 5173 (vite, which runs with --strictPort) must both be free, in every mode.
  foreach ($p in @([int]$env:SEWA_API_PORT, $sitePort)) {
    $busy = $false
    try { $busy = [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue) } catch { Write-Host "Could not check whether port $p is free ($($_.Exception.Message))."; if (-not $dry) { exit 1 } }
    if ($busy) {
      $msg = "Port $p is already in use. Free it, or pick another backend port with -ApiPort (the site port 5173 is fixed)."
      if ($dry) { Write-Host "[dry-run] WOULD FAIL: $msg" } else { Write-Host $msg; exit 1 }
    } elseif ($dry) { Write-Host "[dry-run] port $p is free" }
  }
}
function Get-ModelProblem {
  # Is a model configured? Names only, a key value is never printed.
  if ($env:LLM_PROVIDER -eq 'openai') {
    if (-not $env:OPENAI_API_KEY) { return 'LLM_PROVIDER=openai but OPENAI_API_KEY is empty' }
    if (-not $env:OPENAI_MODEL) { return 'LLM_PROVIDER=openai but OPENAI_MODEL is empty' }
  } elseif (-not ($env:SEWA_LLM_API_KEY -or $env:NINEROUTER_API_KEY)) { return 'gateway provider but neither SEWA_LLM_API_KEY nor NINEROUTER_API_KEY is set' }
  return $null
}
if ($DryRun) {
  Write-Host "[dry-run] would run: $py -m uvicorn app.main:app --port $($env:SEWA_API_PORT) (in backend), then npm run dev -- $(if ($Lan) { '--host 0.0.0.0 ' })--strictPort (in frontend)"
  Test-PortsFree $true
  if ($Stage) {
    $mp = Get-ModelProblem
    Write-Host "[dry-run] -Stage: LAN $(if ($lanIp) { $env:PUBLIC_BASE_URL } else { 'n/a' }), mode $($env:SEWA_LLM_MODE), portal LLM $($env:SEWA_PORTAL_LLM), model config: $(if ($mp) { 'RED - ' + $mp } else { 'present' })"
    Write-Host '[dry-run] -Stage would then: wait for /api/health, scam-AI self-test, ops\prewarm.ps1 -LiveProbe, POST /api/demo/reset, print the checklist.'
  }
  exit 0
}
if (-not (Test-Path $py)) { Write-Host 'No .venv - run ops\setup.ps1 first'; exit 1 }
Test-PortsFree $false
$be = Start-Process -FilePath $py -ArgumentList '-m', 'uvicorn', 'app.main:app', '--port', $env:SEWA_API_PORT -WorkingDirectory (Join-Path $root 'backend') -PassThru -NoNewWindow
if (-not $Stage) {
  try { Push-Location (Join-Path $root 'frontend'); if ($Lan) { npm run dev -- --host 0.0.0.0 --strictPort } else { npm run dev -- --strictPort } } finally { Pop-Location; if ($be -and -not $be.HasExited) { Stop-Process -Id $be.Id -Force } }
  exit 0
}

# ---- -Stage: start the site too, run the pre-stage checks, print the checklist, then keep serving ----
$api = "http://127.0.0.1:$($env:SEWA_API_PORT)"
$hdr = @{ 'X-Demo-Role' = 'organiser' }
if ($env:SEWA_OPERATOR_TOKEN) { $hdr['X-Operator-Token'] = $env:SEWA_OPERATOR_TOKEN }
$checks = New-Object System.Collections.ArrayList
function Add-Check($name, $status, $detail) { [void]$checks.Add([pscustomobject]@{ Name = $name; Status = $status; Detail = $detail }) }
function Wait-Http($url, $secs) {
  $end = (Get-Date).AddSeconds($secs)
  while ((Get-Date) -lt $end) {
    try { return Invoke-RestMethod -Uri $url -TimeoutSec 5 } catch { Start-Sleep -Milliseconds 700 }
    if ($be.HasExited) { return $null }
  }
  return $null
}
$vite = $null
$failed = $true
try {
  $npm = (Get-Command npm.cmd).Source
  $vite = Start-Process -FilePath $npm -ArgumentList 'run', 'dev', '--', '--host', '0.0.0.0', '--strictPort' -WorkingDirectory (Join-Path $root 'frontend') -PassThru -NoNewWindow
  $h = Wait-Http "$api/api/health" 90
  if (-not $h) { Add-Check 'Backend health' 'FAIL' "no answer from $api/api/health within 90 s" }
  else {
    $mp = Get-ModelProblem
    $okMode = ($h.llm_mode -eq 'record')
    Add-Check 'Backend health' $(if ($h.ok) { 'OK' } else { 'FAIL' }) "ok=$($h.ok)  model=$($h.model)"
    Add-Check 'LLM mode' $(if ($okMode) { 'OK' } else { 'FAIL' }) "llm_mode=$($h.llm_mode) (stage needs record; replay means saved answers only)"
    Add-Check 'Model configured' $(if ($mp -or -not $h.model) { 'FAIL' } else { 'OK' }) $(if ($mp) { $mp } elseif (-not $h.model) { 'health reports no model' } else { "provider $(if ($env:LLM_PROVIDER) { $env:LLM_PROVIDER } else { 'gateway' }), model $($h.model)" })
    $site = Wait-Http "http://127.0.0.1:$sitePort/api/health" 60
    Add-Check 'Site up (vite proxy to backend)' $(if ($site -and $site.ok) { 'OK' } else { 'FAIL' }) "http://127.0.0.1:$sitePort/api/health"
    $lanSite = $null; try { $lanSite = Invoke-RestMethod -Uri "$($env:PUBLIC_BASE_URL)/api/health" -TimeoutSec 8 } catch { }
    Add-Check 'LAN URL answers on this laptop' $(if ($lanSite -and $lanSite.ok) { 'OK' } else { 'FAIL' }) "Phone URL $($env:PUBLIC_BASE_URL) (a phone scan is still a manual test: HACKDAY, Phone verification)"

    # 1. scam-AI self-test exactly as HACKDAY describes: pass = rules + AI check, held, ai_review with model and reason
    try {
      $body = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'scam-ai-selftest.json'))
      $r = Invoke-RestMethod -Method Post -Uri "$api/api/portal/opportunities" -Headers $hdr -ContentType 'application/json' -Body $body -TimeoutSec 180
      $ai = $r.ai_review
      $pass = ($r.scam_check -eq 'rules + AI check') -and ($r.held -eq $true) -and $ai -and $ai.model -and $ai.reason
      Add-Check 'Scam-AI self-test' $(if ($pass) { 'OK' } else { 'FAIL' }) "scam_check='$($r.scam_check)' held=$($r.held) model=$(if ($ai) { $ai.model } else { 'none' }) source=$($r.scam_ai_source)"
    } catch { Add-Check 'Scam-AI self-test' 'FAIL' $_.Exception.Message }

    # 2. prewarm against the live model (also proves reachability with one uncached call)
    $pwJson = Join-Path ([IO.Path]::GetTempPath()) "sewa-prewarm-$PID.json"
    Write-Host ''
    & (Join-Path $PSScriptRoot 'prewarm.ps1') -Api $api -LiveProbe -JsonOut $pwJson
    $pwExit = $LASTEXITCODE
    if (Test-Path $pwJson) {
      foreach ($row in (Get-Content $pwJson -Raw | ConvertFrom-Json).rows) {
        Add-Check "Prewarm: $($row.step)" $(if ($row.result -eq 'ok' -and $row.ai_ok -ne $false) { 'OK' } else { 'FAIL' }) "$([math]::Round($row.seconds, 1)) s  $($row.note)"
      }
      Remove-Item $pwJson -Force
    } else { Add-Check 'Prewarm' 'FAIL' "no result file (prewarm exit $pwExit)" }

    # 3. reset LAST: it clears cards, postings, profiles and passports (state only). The AI answer cache is a different folder, so the prewarm stays useful,
    #    and the phone/QR step starts from a clean state.
    try { $null = Invoke-RestMethod -Method Post -Uri "$api/api/demo/reset" -Headers $hdr -TimeoutSec 60; Add-Check 'Demo reset (clean state, cache kept)' 'OK' 'POST /api/demo/reset' }
    catch { Add-Check 'Demo reset (clean state, cache kept)' 'FAIL' $_.Exception.Message }
  }
  Add-Check 'Phone reaches the QR URL' 'MANUAL' "on a phone on the venue Wi-Fi or hotspot, open $($env:PUBLIC_BASE_URL) (the QR address). The check above only proves this laptop can reach itself. If it does not load, see HACKDAY, Phone verification"
  Add-Check 'Chrome hardware acceleration' 'MANUAL' 'cannot be read by a script. Chrome: Settings > System > "Use graphics acceleration when available" ON, relaunch, then chrome://gpu must say "Hardware accelerated" for WebGL'

  Write-Host ''
  Write-Host '=== STAGE CHECKLIST ===' 
  foreach ($c in $checks) {
    $color = switch ($c.Status) { 'OK' { 'Green' } 'FAIL' { 'Red' } default { 'Yellow' } }
    Write-Host ('[{0,-6}] {1}  {2}' -f $c.Status, $c.Name, $c.Detail) -ForegroundColor $color
  }
  $red = @($checks | Where-Object { $_.Status -eq 'FAIL' }).Count
  if ($red -gt 0) {
    Write-Host "`n$red automatic check(s) RED. Fix them and run again. Stopping." -ForegroundColor Red
    if (@($checks | Where-Object { $_.Status -eq 'FAIL' -and $_.Name -like '*live model probe*' }).Count -gt 0) {
      Write-Host 'NO MODEL ANSWERED (no internet, or the key/endpoint is wrong). If the venue internet is down, run the demo from saved answers instead: set SEWA_LLM_MODE=replay in .env, run ops\start.ps1 -Lan (not -Stage, which needs a live model), and say "this is a saved answer", never "live". See docs/HACKDAY.md, "Offline stage".' -ForegroundColor Yellow
    }
  }
  else {
    $failed = $false
    Write-Host "`nAll automatic checks green. Open $($env:PUBLIC_BASE_URL) on the laptop (same URL the QR uses). Do the manual Chrome check. Ctrl+C stops everything." -ForegroundColor Green
    Wait-Process -Id $vite.Id
  }
} finally {
  if ($vite -and -not $vite.HasExited) { & taskkill /PID $vite.Id /T /F | Out-Null }
  if ($be -and -not $be.HasExited) { Stop-Process -Id $be.Id -Force }
}
if ($failed) { exit 1 }
