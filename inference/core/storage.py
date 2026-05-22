import os
import uuid
from datetime import datetime
from pathlib import Path

import httpx


from core.env_util import optional_env


def read_env(name: str) -> str:
    return os.getenv(name, "").strip()


SUPABASE_URL = read_env("SUPABASE_URL")
SUPABASE_KEY = read_env("SUPABASE_SERVICE_KEY")
STORAGE_BUCKET = read_env("SUPABASE_SNAPSHOT_BUCKET")
LOCAL_SNAPSHOT_DIR = Path(optional_env("LOCAL_SNAPSHOT_DIR", "snapshots")).resolve()
LOCAL_SNAPSHOT_BASE_URL = optional_env(
    "LOCAL_SNAPSHOT_BASE_URL",
    "http://localhost:8000/snapshots",
)


def _headers(content_type: str) -> dict:
    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": content_type,
    }


async def upload_snapshot(
    media_bytes: bytes,
    camera_id: str,
    detected_at: datetime,
    extension: str = "jpg",
    content_type: str = "image/jpeg",
    stem: str | None = None,
) -> str:
    """
    Upload a JPEG snapshot to Supabase Storage.

    Returns:
        Public URL of the uploaded snapshot.

    Raises:
        RuntimeError if upload fails.
    """
    ts   = detected_at.strftime("%Y%m%d_%H%M%S")
    safe_ext = extension.strip(".").lower() or "jpg"
    base = stem or f"{ts}_{uuid.uuid4().hex[:8]}"
    name = f"{camera_id}/{base}.{safe_ext}"

    if not SUPABASE_URL or not SUPABASE_KEY or not STORAGE_BUCKET:
        path = LOCAL_SNAPSHOT_DIR / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(media_bytes)
        return f"{LOCAL_SNAPSHOT_BASE_URL}/{name}"

    url  = f"{SUPABASE_URL}/storage/v1/object/{STORAGE_BUCKET}/{name}"

    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.post(url, content=media_bytes, headers=_headers(content_type))

    if resp.status_code not in (200, 201):
        raise RuntimeError(
            f"Snapshot upload failed [{resp.status_code}]: {resp.text}"
        )

    public_url = (
        f"{SUPABASE_URL}/storage/v1/object/public/{STORAGE_BUCKET}/{name}"
    )
    return public_url
