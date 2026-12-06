# INSTALL CHECKLIST (print this page) - clean Windows laptop, Sun 6 / Mon 7 Dec, at home

Do it at home on good Wi-Fi: the repo is about 400 MB. Windows 10/11 **x64** (the offline kit and Python wheels are x64; ARM is untested). Use plain PowerShell, not double-click, not as admin.

## A. Pre-check (10 min) - paste each line, compare with "Expect"
| Check | Command | Expect |
|---|---|---|
| PowerShell | `$PSVersionTable.PSVersion` | 5.1 or newer |
| Python | `python --version` | `Python 3.13.x` |
| Python is 64-bit | `python -c "import struct;print(struct.calcsize('P')*8)"` | `64` |
| Python is real | `(Get-Command python).Source` | NOT in `WindowsApps` (that is the Store stub) |
| Node | `node --version` | `v20.19+` or `v22.12+` (Node 22 LTS best) |
| npm | `npm --version` | a number |
| git | `git --version` | `git version 2.x` |
| CPU | `$env:PROCESSOR_ARCHITECTURE` | `AMD64` (not `ARM64`) |
| tar | `tar --version` | `bsdtar ...` |
| Ports free | `Get-NetTCPConnection -State Listen -LocalPort 8010,5173 -EA SilentlyContinue` | prints nothing |
| Long paths | `(Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem).LongPathsEnabled` | `1` (if `0`: install may still work from `C:\sewa`; tell Shubh) |

## B. If a check fails
- **Python missing, wrong version, or in WindowsApps:** install Python **3.13 x64** from python.org and tick **"Add python.exe to PATH"**. Then Settings -> Apps -> Advanced app settings -> App execution aliases: turn **off** `python.exe` and `python3.exe`. Open a NEW PowerShell and re-run the check. (setup.ps1 now stops with a plain message if Python is not 3.11-3.13 x64 or Node is older than 20.19/22.12.)
- **Node too old or missing:** install Node **22 LTS** from nodejs.org (Vite in the lock file needs 20.19+ or 22.12+). New PowerShell window afterwards.
- **git missing:** install Git for Windows.
- **Port busy:** close what holds it (`Get-NetTCPConnection -LocalPort 8010 | Select OwningProcess`, then `Get-Process -Id <n>`). If 5173 or 8010 is busy, `ops\start.ps1` (every mode) now exits with a one-line "Port ... is already in use" message; vite no longer moves to 5174.

## C. Install
1. Short path, no spaces, NOT inside OneDrive/Desktop/Documents:
   `git clone <repo> C:\sewa; cd C:\sewa; git checkout main`
2. Preview: `powershell -ExecutionPolicy Bypass -File ops\setup.ps1 -DryRun` (changes nothing; read for "MISSING").
3. Real run (a few minutes): `powershell -ExecutionPolicy Bypass -File ops\setup.ps1`
4. No model key? Keep `SEWA_LLM_MODE=replay` in `.env` (the default in `.env.example`). Do NOT use `-Stage`: it goes red without a key.
5. Start: `powershell -ExecutionPolicy Bypass -File ops\start.ps1` (or `-Lan` for the phone; needs a joined Wi-Fi/hotspot)
6. Click **Allow** on the Windows Firewall prompt, **Private networks** (node.exe, and python.exe if asked). Missed it? Windows Security -> Firewall -> Allow an app.
7. Health, in a second window: `curl.exe http://127.0.0.1:8010/api/health`
8. Open http://localhost:5173

## D. Success looks like
- health shows `"ok": true`, with the model and `llm_mode` = `replay`
- the site loads and the drive list is not empty (a red banner = cannot reach the backend; `?mock=1` shows the site without it)
- optional: `cd backend; ..\.venv\Scripts\python -m pytest -q` is green (about 60 s)
- Stuck? Send Shubh the exact red text and the output of section A. Do not paste `.env` or keys.
