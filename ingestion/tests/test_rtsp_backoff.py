"""Reconnect backoff respects configured cap."""

from __future__ import annotations

from unittest.mock import patch


async def _noop_frame(*_args, **_kwargs) -> None:
    return None


def test_backoff_capped_by_max_delay():
    from streams.rtsp_reader import RTSPReader

    with patch("streams.rtsp_reader.settings") as mock_settings:
        mock_settings.rtsp_reconnect_delay = 5
        mock_settings.rtsp_reconnect_max_delay_sec = 60
        reader = RTSPReader(
            camera_id="cam-1",
            rtsp_url="rtsp://example/stream",
            fps=5,
            on_frame=_noop_frame,
        )
        reader._reconnect_attempt = 0
        assert reader._backoff_seconds() == 5.0
        reader._reconnect_attempt = 10
        assert reader._backoff_seconds() == 60.0
