#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="${ROOT_DIR}/.run"
mkdir -p "${LOG_DIR}"

BACKEND_PID_FILE="${LOG_DIR}/backend.pid"
INFERENCE_PID_FILE="${LOG_DIR}/inference.pid"
INGESTION_PID_FILE="${LOG_DIR}/ingestion.pid"

MAX_RESTARTS=5

function require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { echo "[error] missing command: $1"; exit 1; }
}

function ensure_env_file() {
  local target="$1"
  local example="$2"
  if [[ ! -f "${target}" ]]; then
    cp "${example}" "${target}"
    echo "[warn] created ${target} from example; update secrets before production use"
  fi
}

function ensure_port_free() {
  local port="$1"
  if ss -ltn "( sport = :${port} )" | rg -q ":${port}"; then
    echo "[error] port ${port} is already in use"
    exit 1
  fi
}

function ensure_redis_reachable() {
  if python3 - <<'PY'
import socket
s = socket.socket()
try:
    s.settimeout(1.0)
    s.connect(("127.0.0.1", 6379))
except Exception:
    raise SystemExit(1)
finally:
    s.close()
PY
  then
    return 0
  fi
  echo "[error] Redis is not reachable at 127.0.0.1:6379 (required by ingestion frame queue)." >&2
  echo "" >&2
  echo "Start Redis from the project root, then retry ./scripts/dev start:" >&2
  echo "  docker compose up -d redis" >&2
  echo "" >&2
  echo "Or install Redis locally and ensure it listens on 6379." >&2
  exit 1
}

function check_prerequisites() {
  require_cmd node
  require_cmd npm
  require_cmd python3
  require_cmd ffmpeg
  require_cmd ffprobe
  require_cmd curl
  require_cmd ss
  require_cmd rg

  if ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"; then
    echo "[error] node 18+ required"
    exit 1
  fi

  python3 - <<'PY'
import sys
raise SystemExit(0 if sys.version_info >= (3, 10) else 1)
PY

  ensure_env_file "${ROOT_DIR}/backend/.env" "${ROOT_DIR}/backend/.env.example"
  ensure_env_file "${ROOT_DIR}/frontend/.env" "${ROOT_DIR}/frontend/.env.example"
  ensure_env_file "${ROOT_DIR}/ingestion/.env" "${ROOT_DIR}/ingestion/.env.example"
  ensure_env_file "${ROOT_DIR}/inference/.env" "${ROOT_DIR}/inference/.env.example"

  # shellcheck source=scripts/lib/merge_env_from_example.sh
  source "${ROOT_DIR}/scripts/lib/merge_env_from_example.sh"
  merge_env_from_example "${ROOT_DIR}/ingestion/.env" "${ROOT_DIR}/ingestion/.env.example"

  [[ -d "${ROOT_DIR}/backend/node_modules" ]] || { echo "[error] run scripts/bootstrap.sh first (backend deps missing)"; exit 1; }
  [[ -x "${ROOT_DIR}/ingestion/.venv/bin/python" ]] || { echo "[error] run scripts/bootstrap.sh first (ingestion venv missing)"; exit 1; }
  [[ -x "${ROOT_DIR}/inference/.venv/bin/python" ]] || { echo "[error] run scripts/bootstrap.sh first (inference venv missing)"; exit 1; }

  ensure_redis_reachable

  ensure_port_free 3000
  # ensure_port_free 5173
  ensure_port_free 8000
}

function run_supervised() {
  local name="$1"
  local pid_file="$2"
  local cmd="$3"
  local log_file="$4"

  (
    attempts=0
    while true; do
      echo "[supervisor:${name}] starting attempt $((attempts+1))" >> "${log_file}"
      bash -lc "${cmd}" >> "${log_file}" 2>&1 || true
      attempts=$((attempts+1))
      if [[ ${attempts} -ge ${MAX_RESTARTS} ]]; then
        echo "[supervisor:${name}] max restart count reached (${MAX_RESTARTS})" >> "${log_file}"
        exit 1
      fi
      sleep $((attempts * 2))
    done
  ) &
  echo $! > "${pid_file}"
}

function wait_health() {
  echo "[check] backend health..."
  for _ in {1..60}; do
    if curl -fsS "http://localhost:3000/api/health" >/dev/null 2>&1; then
      echo "  backend ok"
      break
    fi
    sleep 1
  done

  echo "[check] inference health..."
  for _ in {1..60}; do
    if curl -fsS "http://localhost:8000/health" >/dev/null 2>&1; then
      echo "  inference ok"
      break
    fi
    sleep 1
  done
}

check_prerequisites

run_supervised "backend" "${BACKEND_PID_FILE}" "cd \"${ROOT_DIR}/backend\" && npm run dev" "${LOG_DIR}/backend.log"
run_supervised "inference" "${INFERENCE_PID_FILE}" "cd \"${ROOT_DIR}/inference\" && .venv/bin/python -m uvicorn api.main:app --host 0.0.0.0 --port 8000" "${LOG_DIR}/inference.log"
run_supervised "ingestion" "${INGESTION_PID_FILE}" "cd \"${ROOT_DIR}/ingestion\" && .venv/bin/python main.py" "${LOG_DIR}/ingestion.log"

wait_health

echo
echo "Services started."
echo "Logs:"
echo "  ${LOG_DIR}/backend.log"
echo "  ${LOG_DIR}/inference.log"
echo "  ${LOG_DIR}/ingestion.log"
echo
echo "PIDs:"
echo "  backend:   $(cat "${BACKEND_PID_FILE}")"
echo "  inference: $(cat "${INFERENCE_PID_FILE}")"
echo "  ingestion: $(cat "${INGESTION_PID_FILE}")"
echo
echo "First-time DB cameras (zone + RTSP rows for ingestion):"
echo "  ${ROOT_DIR}/scripts/seed-pipeline-cameras.sh"
echo "  (or: ${ROOT_DIR}/scripts/dev seed-cameras)"
