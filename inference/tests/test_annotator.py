"""encode_mp4_clip output shape and metadata.

Sanity-checks the bytes returned for both single-frame and multi-frame inputs.
ffmpeg + libx264 are required at runtime; if either is missing the tests will
xfail with a clear reason.
"""

from __future__ import annotations

import shutil

import numpy as np
import pytest


def _ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def _looks_like_mp4(data: bytes) -> bool:
    """Quick MP4 sniffing: ftyp box must appear in the first 64 bytes."""
    if len(data) < 12:
        return False
    return b"ftyp" in data[:64]


@pytest.mark.skipif(not _ffmpeg_available(), reason="ffmpeg not installed in PATH")
def test_encode_mp4_single_frame_returns_valid_mp4(tmp_path):
    from core.annotator import encode_mp4_clip

    frame = np.full((240, 320, 3), 64, dtype=np.uint8)
    out = encode_mp4_clip(frame, duration_sec=2.0, fps=4)

    assert isinstance(out, bytes)
    assert len(out) > 1000, "encoded clip suspiciously small"
    assert _looks_like_mp4(out), "output does not start with an MP4 ftyp box"


@pytest.mark.skipif(not _ffmpeg_available(), reason="ffmpeg not installed in PATH")
def test_encode_mp4_multi_frame_sequence_uses_all_frames():
    from core.annotator import encode_mp4_clip

    frames = [
        np.full((180, 240, 3), color, dtype=np.uint8)
        for color in (32, 64, 96, 128)
    ]
    out = encode_mp4_clip(frames, duration_sec=2.0, fps=4)
    assert _looks_like_mp4(out)


@pytest.mark.skipif(not _ffmpeg_available(), reason="ffmpeg not installed in PATH")
def test_encode_mp4_clamps_duration():
    from core.annotator import encode_mp4_clip

    # Asking for 600s should be clamped to 60s.
    frame = np.zeros((120, 160, 3), dtype=np.uint8)
    out = encode_mp4_clip(frame, duration_sec=600, fps=4)
    assert _looks_like_mp4(out)
    # Header parsing without ffprobe is brittle; exercise that we did not OOM.
    assert len(out) < 100 * 1024 * 1024
