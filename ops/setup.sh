#!/usr/bin/env bash
# One-command setup (macOS/Linux/Git Bash). Usage: bash ops/setup.sh [--dry-run] [--skip-frontend]
# Creates .venv, installs backend deps, installs frontend deps only if frontend/node_modules is missing (an existing
# folder or junction is never touched), copies .env.example to .env if missing. --dry-run changes nothing.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DRY=0; SKIPFE=0
for a in "$@"; do case "$a" in --dry-run) DRY=1;; --skip-frontend) SKIPFE=1;; esac; done
step() { if [ "$DRY" = 1 ]; then echo "[dry-run] $1"; else echo "$1"; shift; "$@"; fi; }
for t in python3 node npm; do command -v "$t" >/dev/null 2>&1 || { echo "MISSING: $t is not on PATH"; [ "$DRY" = 1 ] || exit 1; }; done
if [ -x "$ROOT/.venv/bin/python" ]; then PY="$ROOT/.venv/bin/python"; elif [ -x "$ROOT/.venv/Scripts/python.exe" ]; then PY="$ROOT/.venv/Scripts/python.exe"; else PY=""; fi
if [ -z "$PY" ]; then step "Create .venv" python3 -m venv "$ROOT/.venv"; PY="$ROOT/.venv/bin/python"; [ -x "$PY" ] || PY="$ROOT/.venv/Scripts/python.exe"; else echo ".venv exists - reusing"; fi
step "pip install -r backend/requirements.txt" "$PY" -m pip install -q -r "$ROOT/backend/requirements.txt"
if [ "$SKIPFE" = 1 ]; then echo "Skipping frontend (--skip-frontend)"
elif [ -e "$ROOT/frontend/node_modules" ]; then echo "frontend/node_modules exists (folder or junction) - not reinstalling"
else step "npm ci in frontend" npm --prefix "$ROOT/frontend" ci; fi
if [ ! -e "$ROOT/.env" ]; then step "Copy .env.example to .env" cp "$ROOT/.env.example" "$ROOT/.env"; else echo ".env exists - left unchanged"; fi
echo; echo "Done. Start everything with: bash ops/start.sh   (backend :8010, site :5173)"
