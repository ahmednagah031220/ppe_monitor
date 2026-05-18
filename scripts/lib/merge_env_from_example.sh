#!/usr/bin/env bash
# Append KEY=value lines from .env.example when KEY is absent in target .env.
# Does not overwrite existing keys or secrets.

merge_env_from_example() {
  local target="$1"
  local example="$2"

  if [[ ! -f "${example}" ]]; then
    echo "[merge_env] skip: missing example ${example}" >&2
    return 0
  fi
  if [[ ! -f "${target}" ]]; then
    cp "${example}" "${target}"
    echo "[merge_env] created ${target} from example"
    return 0
  fi

  local added=0
  while IFS= read -r line || [[ -n "${line}" ]]; do
    [[ "${line}" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line//[[:space:]]/}" ]] && continue
    [[ "${line}" == *"="* ]] || continue
    local key="${line%%=*}"
    key="${key//[[:space:]]/}"
    [[ "${key}" =~ ^[A-Z][A-Z0-9_]*$ ]] || continue
    if ! grep -qE "^[[:space:]]*${key}=" "${target}" 2>/dev/null; then
      printf '%s\n' "${line}" >> "${target}"
      added=$((added + 1))
      echo "[merge_env] appended ${key} to ${target}"
    fi
  done < "${example}"

  if [[ ${added} -eq 0 ]]; then
    echo "[merge_env] ${target} already has all keys from $(basename "${example}")"
  fi
}
