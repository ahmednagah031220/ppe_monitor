"""Video source factory dispatching.

Verifies build_single_source returns the right concrete source for each
VIDEO_SOURCE value. We don't start any source; we just check the type.
"""

from __future__ import annotations

import pytest


async def _noop(_frame, _ts):  # pragma: no cover - signature placeholder
    return None


def test_build_rtsp_source(monkeypatch):
    monkeypatch.setenv("VIDEO_SOURCE", "rtsp")
    monkeypatch.setenv("RTSP_URL", "rtsp://example/stream")
    import importlib
    import config.settings as settings_mod

    importlib.reload(settings_mod)
    from streams import video_sources

    importlib.reload(video_sources)

    src = video_sources.build_single_source(_noop)
    assert isinstance(src, video_sources.RTSPStreamSource)


def test_build_file_source(monkeypatch, tmp_path):
    fake_path = tmp_path / "fake.mp4"
    fake_path.write_bytes(b"")
    monkeypatch.setenv("VIDEO_SOURCE", "file")
    monkeypatch.setenv("VIDEO_PATH", str(fake_path))
    monkeypatch.setenv("RTSP_URL", "")
    monkeypatch.setenv("STRICT_LIVE_MODE", "false")

    import importlib
    import config.settings as settings_mod

    importlib.reload(settings_mod)
    from streams import video_sources

    importlib.reload(video_sources)

    src = video_sources.build_single_source(_noop)
    assert isinstance(src, video_sources.VideoFileSource)


def test_build_webcam_source(monkeypatch):
    monkeypatch.setenv("VIDEO_SOURCE", "webcam")
    monkeypatch.setenv("RTSP_URL", "")
    monkeypatch.setenv("WEBCAM_INDEX", "0")
    monkeypatch.setenv("STRICT_LIVE_MODE", "false")

    import importlib
    import config.settings as settings_mod

    importlib.reload(settings_mod)
    from streams import video_sources

    importlib.reload(video_sources)

    src = video_sources.build_single_source(_noop)
    assert isinstance(src, video_sources.WebcamSource)
