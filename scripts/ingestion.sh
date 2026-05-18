#!/usr/bin/env bash
# Run the ingestion service (foreground). Requires ingestion/.env and Redis.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/merge_env_from_example.sh
source "${ROOT_DIR}/scripts/lib/merge_env_from_example.sh"
merge_env_from_example "${ROOT_DIR}/ingestion/.env" "${ROOT_DIR}/ingestion/.env.example"
cd "${ROOT_DIR}/ingestion"
exec .venv/bin/python main.py
