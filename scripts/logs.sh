#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="${ROOT_DIR}/.run"
mkdir -p "${LOG_DIR}"

touch "${LOG_DIR}/backend.log" "${LOG_DIR}/inference.log" "${LOG_DIR}/ingestion.log"

tail -n 100 -f "${LOG_DIR}/backend.log" "${LOG_DIR}/inference.log" "${LOG_DIR}/ingestion.log" | while IFS= read -r line; do
  case "$line" in
    *backend.log*) echo "[backend] ${line}" ;;
    *inference.log*) echo "[inference] ${line}" ;;
    *ingestion.log*) echo "[ingestion] ${line}" ;;
    *) echo "${line}" ;;
  esac
done
