"""Settings validator behaviour.

Builds Settings instances with explicit kwargs to exercise validation paths
without reading the live .env file.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError


_BASE = {
    "redis_host": "localhost",
    "redis_port": 6379,
    "redis_password": "",
    "inference_url": "http://localhost:8000",
    "backend_url": "http://localhost:3000/api",
    "ppe_internal_api_secret": "test-secret",
    "camera_poll_interval": 30,
    "frame_queue_name": "frames",
    "default_required_ppe": "helmet",
    "redis_brpop_timeout_sec": 2,
    "worker_error_sleep_sec": 1,
    "inference_request_timeout_sec": 15,
    "backend_report_timeout_sec": 5,
    "backend_fetch_timeout_sec": 5,
    "stream_graceful_shutdown_timeout_sec": 3,
    "rtsp_reconnect_delay": 5,
    "video_source": "rtsp",
    "rtsp_url": "rtsp://example/stream",
}


def test_baseline_settings_valid():
    from config.settings import Settings

    settings = Settings(**_BASE, _env_file=None)
    assert settings.video_source == "rtsp"


def test_missing_internal_secret_raises():
    from config.settings import Settings

    bad = {**_BASE, "ppe_internal_api_secret": "   "}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "PPE_INTERNAL_API_SECRET" in str(exc.value)


def test_short_internal_secret_raises():
    from config.settings import Settings

    bad = {**_BASE, "ppe_internal_api_secret": "short"}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "PPE_INTERNAL_API_SECRET" in str(exc.value)


def test_invalid_log_format_raises():
    from config.settings import Settings

    bad = {**_BASE, "log_format": "xml"}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "LOG_FORMAT" in str(exc.value)


def test_invalid_video_source_raises():
    from config.settings import Settings

    bad = {**_BASE, "video_source": "magnet"}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "VIDEO_SOURCE" in str(exc.value)


def test_file_source_requires_video_path():
    from config.settings import Settings

    bad = {**_BASE, "video_source": "file", "video_path": ""}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "VIDEO_PATH" in str(exc.value)


def test_rtsp_source_allows_empty_rtsp_url():
    """Backend-synced RTSP mode uses per-camera rtsp_url from the API."""
    from config.settings import Settings

    ok = {**_BASE, "video_source": "rtsp", "rtsp_url": ""}
    settings = Settings(**ok, _env_file=None)
    assert settings.video_source == "rtsp"
    assert settings.rtsp_url == ""


def test_max_frame_queue_depth_must_be_positive():
    from config.settings import Settings

    bad = {**_BASE, "max_frame_queue_depth": 0}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "max_frame_queue_depth" in str(exc.value).lower()


def test_strict_live_mode_requires_rtsp():
    from config.settings import Settings

    bad = {**_BASE, "video_source": "file", "video_path": "/tmp/x.mp4", "strict_live_mode": True}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "STRICT_LIVE_MODE" in str(exc.value)


def test_throttle_max_must_be_at_least_min():
    from config.settings import Settings

    bad = {**_BASE, "adaptive_throttle_min_fps": 8, "adaptive_throttle_max_fps": 4}
    with pytest.raises(ValidationError) as exc:
        Settings(**bad, _env_file=None)
    assert "ADAPTIVE_THROTTLE_MAX_FPS" in str(exc.value)


def test_connectivity_defaults_when_omitted():
    from config.settings import Settings

    s = Settings(**_BASE, _env_file=None)
    assert s.rtsp_probe_timeout_sec == 10.0
    assert s.rtsp_frame_timeout_sec == 30.0
    assert s.rtsp_reconnect_max_delay_sec == 60
    assert s.connection_report_debounce_sec == 5.0
    assert s.worker_idle_poll_sec == 2


def test_connectivity_invalid_strings_use_defaults():
    from config.settings import Settings

    s = Settings(
        **_BASE,
        rtsp_probe_timeout_sec="not-a-number",
        rtsp_frame_timeout_sec="",
        connection_report_debounce_sec="???",
        worker_idle_poll_sec="bad",
        rtsp_reconnect_max_delay_sec="nope",
        _env_file=None,
    )
    assert s.rtsp_probe_timeout_sec == 10.0
    assert s.rtsp_frame_timeout_sec == 30.0
    assert s.connection_report_debounce_sec == 5.0
    assert s.worker_idle_poll_sec == 2
    assert s.rtsp_reconnect_max_delay_sec == 60


def test_connectivity_custom_overrides():
    from config.settings import Settings

    s = Settings(
        **_BASE,
        rtsp_probe_timeout_sec="12.5",
        rtsp_frame_timeout_sec="45",
        connection_report_debounce_sec="3",
        worker_idle_poll_sec="7",
        rtsp_reconnect_max_delay_sec="90",
        _env_file=None,
    )
    assert s.rtsp_probe_timeout_sec == 12.5
    assert s.rtsp_frame_timeout_sec == 45.0
    assert s.connection_report_debounce_sec == 3.0
    assert s.worker_idle_poll_sec == 7
    assert s.rtsp_reconnect_max_delay_sec == 90


def test_connectivity_values_clamped_to_bounds():
    from config.settings import Settings

    s = Settings(
        **_BASE,
        rtsp_probe_timeout_sec="9999",
        worker_idle_poll_sec="0",
        _env_file=None,
    )
    assert s.rtsp_probe_timeout_sec == 120.0
    assert s.worker_idle_poll_sec == 1
