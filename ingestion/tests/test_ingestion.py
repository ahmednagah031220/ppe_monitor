import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import asyncio
import numpy as np
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from streams.rtsp_reader import encode_frame_jpeg
from config.models import Camera


# ── encode_frame_jpeg ─────────────────────────────────────────────────────────
def test_encode_frame_jpeg_produces_valid_jpeg():
    frame = np.zeros((720, 1280, 3), dtype=np.uint8)
    data  = encode_frame_jpeg(frame)
    assert isinstance(data, bytes)
    assert data[:2] == b"\xff\xd8"   # JPEG SOI marker


def test_encode_frame_jpeg_quality_affects_size():
    frame  = (np.random.rand(720, 1280, 3) * 255).astype(np.uint8)
    high_q = encode_frame_jpeg(frame, quality=95)
    low_q  = encode_frame_jpeg(frame, quality=20)
    assert len(high_q) > len(low_q)


# ── Camera model ──────────────────────────────────────────────────────────────
def test_camera_defaults():
    cam = Camera(
        id="abc",
        name="Test Cam",
        rtsp_url="rtsp://192.168.1.1/stream",
    )
    assert cam.inference_fps == 1
    assert cam.required_ppe == []
    assert cam.status == "active"


# ── InferenceWorker._report_finalized_events PATCH (mocked) ──────────────────
@pytest.mark.asyncio
async def test_report_finalized_events_patches_media_url():
    """Finalized events PATCH /violations/by-event/<id>/media; they do NOT POST."""
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    patched_url: dict = {"value": None}
    patched_payload: dict = {}

    async def mock_patch(url, json, headers):
        patched_url["value"] = url
        patched_payload.update(json)
        resp = MagicMock()
        resp.status_code = 200
        return resp

    async def mock_post(url, json, headers):  # pragma: no cover - sanity guard
        raise AssertionError("finalized events must not POST")

    mock_client = AsyncMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.patch = mock_patch
    mock_client.post = mock_post

    with patch("workers.inference_worker.httpx.AsyncClient", return_value=mock_client):
        await worker._report_finalized_events(
            events=[{
                "id": "evt-001",
                "track_id": "trk_1",
                "video_url": "https://example.com/clip.mp4",
                "thumbnail_url": "https://example.com/thumb.jpg",
            }],
        )

    assert patched_url["value"].endswith("/violations/by-event/evt-001/media")
    assert patched_payload["video_url"] == "https://example.com/clip.mp4"
    assert patched_payload["thumbnail_url"] == "https://example.com/thumb.jpg"
