"""HTTP client for the inference service ``POST /detect`` endpoint."""

from __future__ import annotations

import httpx

from config.settings import settings


async def post_detect_frame(
    jpeg_bytes: bytes,
    *,
    camera_id: str,
    timestamp: str,
    required_ppe: list[str],
    detection_confidence: float | None = None,
    zone_id: str | None = None,
) -> dict:
    data: dict[str, str] = {
        "camera_id": camera_id,
        "timestamp": timestamp,
        "required_ppe": ",".join(required_ppe),
    }
    if zone_id:
        data["zone_id"] = zone_id
    if detection_confidence is not None:
        data["confidence_threshold"] = str(detection_confidence)

    async with httpx.AsyncClient(timeout=settings.inference_request_timeout_sec) as client:
        resp = await client.post(
            f"{settings.inference_url}/detect",
            files={"frame": ("frame.jpg", jpeg_bytes, "image/jpeg")},
            data=data,
        )
        resp.raise_for_status()
        return resp.json()
