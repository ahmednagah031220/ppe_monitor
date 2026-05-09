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

for service in backend frontend ingestion inference; do
  if [[ ! -f "${ROOT_DIR}/${service}/.env" && -f "${ROOT_DIR}/${service}/.env.example" ]]; then
    cp "${ROOT_DIR}/${service}/.env.example" "${ROOT_DIR}/${service}/.env"
    echo "[bootstrap] created ${service}/.env from example"
  fi
done

echo "[bootstrap] complete."
