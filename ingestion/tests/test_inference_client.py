"""Unit tests for inference HTTP client."""

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from workers.inference_client import post_detect_frame


@pytest.mark.asyncio
async def test_post_detect_frame_posts_multipart_and_parses_json():
    mock_response = MagicMock()
    mock_response.raise_for_status = MagicMock()
    mock_response.json.return_value = {"persons": []}

    mock_client = AsyncMock()
    mock_client.post = AsyncMock(return_value=mock_response)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)

    with patch("workers.inference_client.httpx.AsyncClient", return_value=mock_client):
        with patch("workers.inference_client.settings") as mock_settings:
            mock_settings.inference_url = "http://inference:8000"
            mock_settings.inference_request_timeout_sec = 5.0

            result = await post_detect_frame(
                b"jpeg",
                camera_id="cam-1",
                timestamp="2026-01-01T00:00:00Z",
                required_ppe=["helmet", "vest"],
                detection_confidence=0.42,
                zone_id="zone-1",
            )

    assert result == {"persons": []}
    mock_client.post.assert_awaited_once()
    call = mock_client.post.await_args
    assert call.args[0] == "http://inference:8000/detect"
    data = call.kwargs["data"]
    assert data["camera_id"] == "cam-1"
    assert data["required_ppe"] == "helmet,vest"
    assert data["zone_id"] == "zone-1"
    assert data["confidence_threshold"] == "0.42"
