#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="${ROOT_DIR}/.run"

function print_status() {
  local name="$1"
  local pid_file="$2"
  local fallback_pattern="$3"
  if [[ -f "${pid_file}" ]]; then
    local pid
    pid="$(cat "${pid_file}")"
    if kill -0 "${pid}" >/dev/null 2>&1; then
      echo "${name}: running (pid ${pid})"
      return
    fi
  fi
  if pgrep -af "${fallback_pattern}" | rg -v "status_all.sh|pgrep -af|scripts/dev status|scripts/status_all.sh" >/dev/null 2>&1; then
    echo "${name}: running (detected by process scan)"
    return
  fi
  echo "${name}: stopped"
}

print_status "backend" "${LOG_DIR}/backend.pid" "tsx --watch src/app.ts"
print_status "inference" "${LOG_DIR}/inference.pid" "uvicorn api.main:app --host 0.0.0.0 --port 8000"
print_status "ingestion" "${LOG_DIR}/ingestion.pid" "\\.venv/bin/python main.py"

echo
echo "Infrastructure:"
if python3 - <<'PY'
import socket
s = socket.socket()
try:
    s.settimeout(0.5)
    s.connect(("127.0.0.1", 6379))
except Exception:
    raise SystemExit(1)
finally:
    s.close()
PY
then
  echo "- redis (127.0.0.1:6379): reachable"
else
  echo "- redis (127.0.0.1:6379): not reachable — start with: docker compose up -d redis"
fi

echo
echo "Health probes:"
curl -fsS "http://localhost:3000/api/health" >/dev/null 2>&1 && echo "- backend health: ok" || echo "- backend health: down"
curl -fsS "http://localhost:8000/health" >/dev/null 2>&1 && echo "- inference health: ok" || echo "- inference health: down"
