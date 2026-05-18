"""RTSP probe helper (no live network)."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest


def test_probe_rtsp_stream_success(monkeypatch):
    from streams import rtsp_reader

    mock_result = MagicMock(returncode=0, stdout="video\n")
    monkeypatch.setattr(rtsp_reader.subprocess, "run", lambda *a, **k: mock_result)
    assert rtsp_reader.probe_rtsp_stream("rtsp://example/stream") is True


def test_probe_rtsp_stream_failure(monkeypatch):
    from streams import rtsp_reader

    mock_result = MagicMock(returncode=1, stdout="")
    monkeypatch.setattr(rtsp_reader.subprocess, "run", lambda *a, **k: mock_result)
    assert rtsp_reader.probe_rtsp_stream("rtsp://example/stream") is False
