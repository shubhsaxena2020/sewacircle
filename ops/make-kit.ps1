# Build the offline install kit (a USB-ready folder) on a laptop that already ran ops\setup.ps1 online:
#   powershell -ExecutionPolicy Bypass -File ops\make-kit.ps1 [-Out <folder>]     (default: ..\sewa-kit next to the repo)
# Writes: sewacircle-main.bundle (git bundle of main), wheels\ (pip download of backend\requirements.txt for this Python, Windows x64),
# frontend-node_modules.tgz (this repo's frontend\node_modules, which npm ci made), kit.txt (versions and the commit).
# Uses Windows' own tar.exe (System32): Git's GNU tar reads C:\... as a remote host.
# Use on a laptop with no network:
#   git clone <Kit>\sewacircle-main.bundle sewacircle; cd sewacircle; git checkout main
#   powershell -ExecutionPolicy Bypass -File ops\setup.ps1 -Offline -Kit <Kit>
param([string]$Out = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Out) { $Out = Join-Path (Split-Path -Parent $root) 'sewa-kit' }
$py = Join-Path $root '.venv\Scripts\python.exe'
$nm = Join-Path $root 'frontend\node_modules'
if (-not (Test-Path $py)) { Write-Host 'Run ops\setup.ps1 first (no .venv).'; exit 1 }
if (-not (Test-Path $nm) -or (Get-Item $nm).LinkType) { Write-Host 'frontend\node_modules must be a real folder made by npm ci (not missing, not a junction).'; exit 1 }
New-Item -ItemType Directory -Force (Join-Path $Out 'wheels') | Out-Null
Write-Host 'git bundle of main'
git -C $root bundle create (Join-Path $Out 'sewacircle-main.bundle') main; if ($LASTEXITCODE) { exit $LASTEXITCODE }
Write-Host 'pip download (needs the network once)'
& $py -m pip download -q -r (Join-Path $root 'backend\requirements.txt') -d (Join-Path $Out 'wheels') --only-binary=:all:; if ($LASTEXITCODE) { exit $LASTEXITCODE }
Write-Host 'pack frontend\node_modules'
& (Join-Path $env:SystemRoot 'System32\tar.exe') -czf (Join-Path $Out 'frontend-node_modules.tgz') -C (Join-Path $root 'frontend') node_modules; if ($LASTEXITCODE) { exit $LASTEXITCODE }
$ver = & $py -c "import sys; print('%d.%d' % sys.version_info[:2])"
@("python=$ver", "node=$(node --version)", "commit=$(git -C $root rev-parse --short main)", "made=$(Get-Date -Format s)") | Set-Content -Encoding utf8 (Join-Path $Out 'kit.txt')
Write-Host "Kit ready: $Out"; Get-Content (Join-Path $Out 'kit.txt')
