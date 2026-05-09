#!/usr/bin/env bash
# End-to-end performance probe + automated test orchestrator.
# Usage:
#   ./scripts/dev test           # perf probe + unit suites (default: all)
#   ./scripts/dev test perf      # perf probe only
#   ./scripts/dev test unit      # unit suites only
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="${ROOT_DIR}/.run"
mkdir -p "${LOG_DIR}"

mode="${1:-all}"
case "${mode}" in
  perf|unit|all) ;;
  *)
    echo "Usage: scripts/dev test {perf|unit|all}"
    exit 1
    ;;
esac

function require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { echo "[error] missing command: $1"; exit 1; }
}

require_cmd node
require_cmd python3
require_cmd curl

# Load backend secrets without leaking them to the environment of children we don't trust.
if [[ ! -f "${ROOT_DIR}/backend/.env" ]]; then
  echo "[error] backend/.env not found; run ./scripts/dev bootstrap first"
  exit 1
fi

JWT_SECRET="$(rg --no-line-number '^JWT_SECRET=' "${ROOT_DIR}/backend/.env" | head -n1 | cut -d= -f2-)"
if [[ -z "${JWT_SECRET}" ]]; then
  echo "[error] JWT_SECRET missing in backend/.env"
  exit 1
fi

# Mint a 5-minute admin JWT for probing authenticated endpoints. Never written to disk.
PROBE_TOKEN="$(
  cd "${ROOT_DIR}/backend" && \
  JWT_SECRET="${JWT_SECRET}" node -e "
    const jwt = require('jsonwebtoken');
    const t = jwt.sign(
      { id: '00000000-0000-0000-0000-000000000001', email: 'probe@local', role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '5m' },
    );
    process.stdout.write(t);
  "
)"

if [[ -z "${PROBE_TOKEN}" ]]; then
  echo "[error] failed to mint probe JWT"
  exit 1
fi

INFERENCE_PY="${ROOT_DIR}/inference/.venv/bin/python"
INGESTION_PY="${ROOT_DIR}/ingestion/.venv/bin/python"

function pick_python() {
  local preferred="$1"
  if [[ -x "${preferred}" ]]; then
    echo "${preferred}"
  else
    echo "python3"
  fi
}

function run_perf() {
  local rest_py
  local pipe_py
  rest_py="$(pick_python "${INFERENCE_PY}")"
  pipe_py="$(pick_python "${INGESTION_PY}")"

  echo
  echo "=== perf probe: REST + inference ==="
  PROBE_TOKEN="${PROBE_TOKEN}" \
  PERF_OUT="${LOG_DIR}/perf_rest.json" \
    "${rest_py}" "${ROOT_DIR}/scripts/perf/probe_rest.py" || {
      echo "[warn] probe_rest.py failed; check output above"
    }

  echo
  echo "=== perf probe: pipeline + queue ==="
  PERF_OUT="${LOG_DIR}/perf_pipeline.json" \
    "${pipe_py}" "${ROOT_DIR}/scripts/perf/probe_pipeline.py" || {
      echo "[warn] probe_pipeline.py failed; check output above"
    }

  echo
  echo "=== bottleneck summary ==="
  PERF_REST="${LOG_DIR}/perf_rest.json" \
  PERF_PIPELINE="${LOG_DIR}/perf_pipeline.json" \
    python3 "${ROOT_DIR}/scripts/perf/summary.py" || {
      echo "[warn] summary.py failed; check output above"
    }
}

function run_unit_backend() {
  echo
  echo "=== unit tests: backend (vitest) ==="
  ( cd "${ROOT_DIR}/backend" && npm test --silent ) || return 1
}

function run_unit_python() {
  local svc="$1"
  local req_file="${ROOT_DIR}/${svc}/requirements-dev.txt"
  local venv="${ROOT_DIR}/${svc}/.venv"

  if [[ ! -d "${venv}" ]]; then
    echo "[warn] ${svc}/.venv missing; run ./scripts/dev bootstrap"
    return 1
  fi

  if [[ -f "${req_file}" ]]; then
    "${venv}/bin/pip" install --quiet -r "${req_file}" || true
  fi

  echo
  echo "=== unit tests: ${svc} (pytest) ==="
  ( cd "${ROOT_DIR}/${svc}" && "${venv}/bin/python" -m pytest -q ) || return 1
}

function run_unit() {
  local failed=0
  run_unit_backend   || failed=$((failed + 1))
  run_unit_python ingestion || failed=$((failed + 1))
  run_unit_python inference || failed=$((failed + 1))
  return ${failed}
}

case "${mode}" in
  perf) run_perf ;;
  unit) run_unit ;;
  all)
    run_perf
    run_unit || true
    ;;
esac
