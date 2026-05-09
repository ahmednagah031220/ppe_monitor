#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="${ROOT_DIR}/.run"

function stop_by_pid_file() {
  local name="$1"
  local pid_file="$2"
  if [[ -f "${pid_file}" ]]; then
    local pid
    pid="$(cat "${pid_file}")"
    if kill -0 "${pid}" >/dev/null 2>&1; then
      echo "[stop] ${name} (${pid})"
      kill "${pid}" || true
    fi
    rm -f "${pid_file}"
  fi
}

function stop_by_pattern() {
  local name="$1"
  local pattern="$2"
  if pgrep -f "${pattern}" >/dev/null 2>&1; then
    echo "[stop] ${name} (process scan)"
    pkill -f "${pattern}" || true
  fi
}

stop_by_pid_file "backend" "${LOG_DIR}/backend.pid"
stop_by_pid_file "inference" "${LOG_DIR}/inference.pid"
stop_by_pid_file "ingestion" "${LOG_DIR}/ingestion.pid"

echo "[stop] sweeping matching dev processes..."
stop_by_pattern "backend" "tsx --watch src/app.ts"
stop_by_pattern "inference" "uvicorn api.main:app --host 0.0.0.0 --port 8000"
stop_by_pattern "ingestion" "\\.venv/bin/python main.py"

if [[ "${1:-}" == "--all" ]]; then
  stop_by_pattern "backend (repeat sweep)" "tsx --watch src/app.ts"
  stop_by_pattern "inference (repeat sweep)" "uvicorn api.main:app --host 0.0.0.0 --port 8000"
  stop_by_pattern "ingestion (repeat sweep)" "\\.venv/bin/python main.py"
fi

echo "Services stop requested."
