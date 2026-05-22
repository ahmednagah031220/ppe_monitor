#!/usr/bin/env bash
# Build repository root `.env` for `docker compose` from backend/.env + env.docker.overlay.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_ENV="${ROOT_DIR}/backend/.env"
OVERLAY="${ROOT_DIR}/env.docker.overlay"
DOCKER_EXAMPLE="${ROOT_DIR}/.env.docker.example"
OUT="${ROOT_DIR}/.env"

if [[ ! -f "${BACKEND_ENV}" ]]; then
  echo "[error] ${BACKEND_ENV} missing. Run: cp backend/.env.example backend/.env and set secrets."
  exit 1
fi

# shellcheck source=scripts/lib/merge_env_from_example.sh
source "${ROOT_DIR}/scripts/lib/merge_env_from_example.sh"

apply_overlay() {
  local target="$1"
  local overlay="$2"
  [[ -f "${overlay}" ]] || return 0
  while IFS= read -r line || [[ -n "${line}" ]]; do
    [[ "${line}" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line//[[:space:]]/}" ]] && continue
    [[ "${line}" == *"="* ]] || continue
    local key="${line%%=*}"
    key="${key//[[:space:]]/}"
    [[ "${key}" =~ ^[A-Z][A-Z0-9_]*$ ]] || continue
    local tmp
    tmp="$(mktemp)"
    grep -vE "^[[:space:]]*${key}=" "${target}" >"${tmp}" 2>/dev/null || true
    printf '%s\n' "${line}" >>"${tmp}"
    mv "${tmp}" "${target}"
  done <"${overlay}"
}

cp "${BACKEND_ENV}" "${OUT}"
apply_overlay "${OUT}" "${OVERLAY}"

if [[ -f "${DOCKER_EXAMPLE}" ]]; then
  merge_env_from_example "${OUT}" "${DOCKER_EXAMPLE}"
fi

# DATABASE_URL for tools that expect a single connection string (never `source` .env — values may contain shell metacharacters)
read_env_val() {
  local key="$1"
  grep -E "^${key}=" "${OUT}" 2>/dev/null | head -n1 | cut -d= -f2- || true
}

existing_db_url="$(read_env_val DATABASE_URL)"
if [[ -z "${existing_db_url}" ]]; then
  pg_host="$(read_env_val POSTGRES_HOST)"
  if [[ -n "${pg_host}" ]]; then
    DATABASE_URL="$(
      OUT_FILE="${OUT}" python3 <<'PY'
import os, urllib.parse as u
from pathlib import Path

def read_key(path: Path, key: str) -> str:
    for line in path.read_text().splitlines():
        if line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        if k.strip() == key:
            return v.strip()
    return ""

p = Path(os.environ["OUT_FILE"])
url = "postgresql://{user}:{pw}@{host}:{port}/{db}".format(
    user=u.quote(read_key(p, "POSTGRES_USER"), safe=""),
    pw=u.quote(read_key(p, "POSTGRES_PASSWORD"), safe=""),
    host=read_key(p, "POSTGRES_HOST"),
    port=read_key(p, "POSTGRES_PORT"),
    db=read_key(p, "POSTGRES_DB"),
)
print(url)
PY
    )"
    db_overlay="$(mktemp)"
    printf 'DATABASE_URL=%s\n' "${DATABASE_URL}" >"${db_overlay}"
    apply_overlay "${OUT}" "${db_overlay}"
    rm -f "${db_overlay}"
  fi
fi

# Keep per-service .env aligned for local non-Docker runs (merge only — never overwrite secrets)
for service in ingestion inference; do
  example="${ROOT_DIR}/${service}/.env.example"
  target="${ROOT_DIR}/${service}/.env"
  if [[ -f "${example}" ]]; then
    [[ -f "${target}" ]] || cp "${example}" "${target}"
    merge_env_from_example "${target}" "${example}"
  fi
done

# Propagate shared secrets/URLs into ingestion when missing
if [[ -f "${ROOT_DIR}/ingestion/.env" ]]; then
  for key in PPE_INTERNAL_API_SECRET INFERENCE_URL BACKEND_URL REDIS_HOST REDIS_PORT; do
    val="$(grep -E "^${key}=" "${OUT}" | head -n1 || true)"
    [[ -n "${val}" ]] || continue
    if ! grep -qE "^${key}=" "${ROOT_DIR}/ingestion/.env" 2>/dev/null; then
      printf '%s\n' "${val}" >>"${ROOT_DIR}/ingestion/.env"
    fi
  done
  apply_overlay "${ROOT_DIR}/ingestion/.env" "${OVERLAY}"
fi

echo "[generate-docker-env] wrote ${OUT} (secrets sourced from backend/.env — do not commit)"
