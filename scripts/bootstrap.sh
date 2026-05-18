#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "[bootstrap] backend dependencies..."
(cd "${ROOT_DIR}/backend" && npm install)

echo "[bootstrap] frontend dependencies..."
(cd "${ROOT_DIR}/frontend" && npm install)

echo "[bootstrap] inference virtualenv..."
(
  cd "${ROOT_DIR}/inference"
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
)

echo "[bootstrap] ingestion virtualenv..."
(
  cd "${ROOT_DIR}/ingestion"
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
)

# shellcheck source=scripts/lib/merge_env_from_example.sh
source "${ROOT_DIR}/scripts/lib/merge_env_from_example.sh"

for service in backend frontend ingestion inference; do
  example="${ROOT_DIR}/${service}/.env.example"
  target="${ROOT_DIR}/${service}/.env"
  if [[ ! -f "${target}" && -f "${example}" ]]; then
    cp "${example}" "${target}"
    echo "[bootstrap] created ${service}/.env from example"
  elif [[ -f "${target}" && -f "${example}" ]]; then
    merge_env_from_example "${target}" "${example}"
  fi
done

echo "[bootstrap] complete."
