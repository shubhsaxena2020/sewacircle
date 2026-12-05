#!/usr/bin/env bash
# Start backend (:8010) + Vite site (:5173) together. Usage: bash ops/start.sh [--dry-run]   (SEWA_API_PORT=xxxx to change port)
# Loads .env (non-empty KEY=VALUE lines); values are never printed. Ctrl+C stops both.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DRY=0; [ "${1:-}" = "--dry-run" ] && DRY=1
[ "${1:-}" = "--stage" ] && { echo "Stage mode is PowerShell-only (LAN detection, prewarm and checklist): run  powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Stage"; exit 2; }
loaded=""
if [ -f "$ROOT/.env" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=(.*)$ ]] || continue
    k="${BASH_REMATCH[1]}"; v="${BASH_REMATCH[2]}"
    v="$(printf '%s' "$v" | sed -E 's/(^|[[:space:]]+)#.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/')"
    [ -n "$v" ] && { export "$k=$v"; loaded="$loaded $k"; }
  done < "$ROOT/.env"
fi
export SEWA_API_PORT="${SEWA_API_PORT:-8010}"
export SEWA_LLM_MODE="${SEWA_LLM_MODE:-replay}"
if [ -x "$ROOT/.venv/bin/python" ]; then PY="$ROOT/.venv/bin/python"; else PY="$ROOT/.venv/Scripts/python.exe"; fi
echo "Loaded from .env:$loaded"
echo "Backend :$SEWA_API_PORT  Site :5173  LLM provider: ${LLM_PROVIDER:-gateway}  mode: $SEWA_LLM_MODE"
if [ "$DRY" = 1 ]; then echo "[dry-run] would run: $PY -m uvicorn app.main:app --port $SEWA_API_PORT (in backend), then npm run dev (in frontend)"; exit 0; fi
[ -x "$PY" ] || { echo "No .venv - run bash ops/setup.sh first"; exit 1; }
(cd "$ROOT/backend" && exec "$PY" -m uvicorn app.main:app --port "$SEWA_API_PORT") &
BE=$!
trap 'kill $BE 2>/dev/null || true' EXIT
cd "$ROOT/frontend" && npm run dev
