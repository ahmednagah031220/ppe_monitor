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


# ── InferenceWorker._report_violation (mocked) ────────────────────────────────
@pytest.mark.asyncio
async def test_report_violation_posts_correct_payload():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker()
    posted_payload = {}

    async def mock_post(url, json, headers):
        posted_payload.update(json)
        resp = MagicMock()
        resp.status_code = 201
        return resp

    mock_client = AsyncMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__  = AsyncMock(return_value=False)
    mock_client.post = mock_post

    with patch("workers.inference_worker.httpx.AsyncClient", return_value=mock_client):
        await worker._report_violation(
            camera_id="cam-101",
            zone_id="zone-1",
            timestamp="2026-04-22T20:00:00+00:00",
            detections=[
                {"violation": True, "missing_ppe": ["helmet"], "confidence": 0.91},
                {"violation": False, "missing_ppe": [],         "confidence": 0.88},
            ],
            snapshot_url="https://example.com/snap.jpg",
        )

    assert posted_payload["camera_id"]   == "cam-101"
    assert "helmet" in posted_payload["missing_ppe"]
    assert posted_payload["confidence"]  == 0.91
    assert posted_payload["snapshot_url"] == "https://example.com/snap.jpg"
