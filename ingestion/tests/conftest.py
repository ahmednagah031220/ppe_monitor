"""Shared pytest fixtures.

Ensures test runs see a sane env for the global Settings singleton in
config/settings.py and exposes a helper that builds a Settings instance with
explicit kwargs so validation paths can be exercised without touching .env.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

# Make `config`, `streams`, `workers` importable even when pytest is launched
# from another directory.
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


SAFE_DEFAULTS = {
    "REDIS_HOST": "localhost",
    "REDIS_PORT": "6379",
    "REDIS_PASSWORD": "",
    "INFERENCE_URL": "http://localhost:8000",
    "BACKEND_URL": "http://localhost:3000/api",
    "PPE_INTERNAL_API_SECRET": "test-secret",
    "CAMERA_POLL_INTERVAL": "30",
    "FRAME_QUEUE_NAME": "frames",
    "DEFAULT_REQUIRED_PPE": "helmet",
    "REDIS_BRPOP_TIMEOUT_SEC": "2",
    "WORKER_ERROR_SLEEP_SEC": "1",
    "INFERENCE_REQUEST_TIMEOUT_SEC": "15",
    "BACKEND_REPORT_TIMEOUT_SEC": "5",
    "BACKEND_FETCH_TIMEOUT_SEC": "5",
    "STREAM_GRACEFUL_SHUTDOWN_TIMEOUT_SEC": "3",
    "RTSP_RECONNECT_DELAY": "5",
    "VIDEO_SOURCE": "rtsp",
    "RTSP_URL": "rtsp://example/stream",
}


@pytest.fixture(autouse=True)
def _isolate_settings_env(monkeypatch):
    for key, value in SAFE_DEFAULTS.items():
        monkeypatch.setenv(key, value)
    yield
