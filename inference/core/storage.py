import os
import uuid
from datetime import datetime

import httpx


SUPABASE_URL    = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY    = os.getenv("SUPABASE_SERVICE_KEY", "")
STORAGE_BUCKET  = os.getenv("SNAPSHOT_BUCKET", "violation-snapshots")


def _headers() -> dict:
    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "image/jpeg",
    }


async def upload_snapshot(
    jpeg_bytes: bytes,
    camera_id: str,
    detected_at: datetime,
) -> str:
    """
    Upload a JPEG snapshot to Supabase Storage.

    Returns:
        Public URL of the uploaded snapshot.

    Raises:
        RuntimeError if upload fails.
    """
    ts   = detected_at.strftime("%Y%m%d_%H%M%S")
    name = f"{camera_id}/{ts}_{uuid.uuid4().hex[:8]}.jpg"
    url  = f"{SUPABASE_URL}/storage/v1/object/{STORAGE_BUCKET}/{name}"

    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.post(url, content=jpeg_bytes, headers=_headers())

    if resp.status_code not in (200, 201):
        raise RuntimeError(
            f"Snapshot upload failed [{resp.status_code}]: {resp.text}"
        )

    public_url = (
        f"{SUPABASE_URL}/storage/v1/object/public/{STORAGE_BUCKET}/{name}"
    )
    return public_url
