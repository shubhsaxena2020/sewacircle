# Start backend (:8010) + Vite site (:5173) together. Usage: powershell -ExecutionPolicy Bypass -File ops\start.ps1 [-ApiPort 8010] [-DryRun] [-Lan]
# Loads .env (non-empty KEY=VALUE lines) into the environment; values are never printed. Ctrl+C stops both.
# -Lan: let a phone on the same Wi-Fi/hotspot open the site. Detects this laptop's LAN IPv4, sets PUBLIC_BASE_URL=http://<ip>:5173 (used for the
# passport QR and verify link) and makes vite listen on 0.0.0.0. Windows Firewall may ask once to allow node.exe: allow it on Private networks.
param([int]$ApiPort = 0, [switch]$DryRun, [switch]$Lan)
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
}
$py = Join-Path $root '.venv\Scripts\python.exe'
Write-Host "Loaded from .env: $($loaded -join ', ')"
Write-Host "Backend :$($env:SEWA_API_PORT)  Site :5173  LLM provider: $(if ($env:LLM_PROVIDER) { $env:LLM_PROVIDER } else { 'gateway' })  mode: $($env:SEWA_LLM_MODE)"
if ($Lan) {
  Write-Host ''
  Write-Host "  Phone URL: $($env:PUBLIC_BASE_URL)   (phone must be on the same Wi-Fi/hotspot)" -ForegroundColor Green
  Write-Host '  Windows Firewall may prompt once for node.exe / python.exe: click Allow (Private networks).'
  Write-Host ''
}
if ($DryRun) { Write-Host "[dry-run] would run: $py -m uvicorn app.main:app --port $($env:SEWA_API_PORT) (in backend), then npm run dev$(if ($Lan) { ' -- --host 0.0.0.0' }) (in frontend)"; exit 0 }
if (-not (Test-Path $py)) { Write-Host 'No .venv - run ops\setup.ps1 first'; exit 1 }
$be = Start-Process -FilePath $py -ArgumentList '-m', 'uvicorn', 'app.main:app', '--port', $env:SEWA_API_PORT -WorkingDirectory (Join-Path $root 'backend') -PassThru -NoNewWindow
try { Push-Location (Join-Path $root 'frontend'); if ($Lan) { npm run dev -- --host 0.0.0.0 } else { npm run dev } } finally { Pop-Location; if ($be -and -not $be.HasExited) { Stop-Process -Id $be.Id -Force } }
