#!/usr/bin/env bash
# Idempotent DB seed: default zone + two RTSP cameras (see backend/scripts/seedPipelineCameras.ts).
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}/backend"
npm run seed:pipeline-cameras
