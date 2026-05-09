"""upload_snapshot filename + local-fallback behaviour.

When Supabase env vars are absent (test env), upload_snapshot writes the file
into LOCAL_SNAPSHOT_DIR and returns a URL derived from LOCAL_SNAPSHOT_BASE_URL.
We exercise that path because:
  * it does not require any network or Supabase credentials,
  * it shares the filename construction with the Supabase code path, so the
    stem-handling guarantee is the same.
"""

from __future__ import annotations

import importlib
from datetime import datetime, timezone
from pathlib import Path

import pytest


@pytest.fixture
def storage_module(tmp_path, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "")
    monkeypatch.setenv("SUPABASE_SNAPSHOT_BUCKET", "")
    monkeypatch.setenv("LOCAL_SNAPSHOT_DIR", str(tmp_path / "snapshots"))
    monkeypatch.setenv("LOCAL_SNAPSHOT_BASE_URL", "http://test/snapshots")

    import core.storage as storage

    importlib.reload(storage)
    return storage


@pytest.mark.asyncio
async def test_upload_snapshot_uses_provided_stem(storage_module, tmp_path):
    detected_at = datetime(2026, 5, 6, 12, 0, 0, tzinfo=timezone.utc)
    url = await storage_module.upload_snapshot(
        media_bytes=b"\x00\x01\x02",
        camera_id="cam-1",
        detected_at=detected_at,
        extension="mp4",
        content_type="video/mp4",
        stem="probe_evidence",
    )

    assert url == "http://test/snapshots/cam-1/probe_evidence.mp4"
    expected_path = (Path(storage_module.LOCAL_SNAPSHOT_DIR) / "cam-1" / "probe_evidence.mp4")
    assert expected_path.exists()
    assert expected_path.read_bytes() == b"\x00\x01\x02"


@pytest.mark.asyncio
async def test_upload_snapshot_generates_default_stem_when_none_provided(storage_module):
    detected_at = datetime(2026, 5, 6, 12, 0, 0, tzinfo=timezone.utc)
    url = await storage_module.upload_snapshot(
        media_bytes=b"\xff\xd8\xff\xe0",
        camera_id="cam-2",
        detected_at=detected_at,
    )

    # Default stem is "<YYYYmmdd_HHMMSS>_<8hex>". Just check the prefix and ext.
    assert url.startswith("http://test/snapshots/cam-2/20260506_120000_")
    assert url.endswith(".jpg")


@pytest.mark.asyncio
async def test_upload_snapshot_normalizes_extension(storage_module):
    detected_at = datetime(2026, 5, 6, 12, 0, 0, tzinfo=timezone.utc)
    url = await storage_module.upload_snapshot(
        media_bytes=b"\x00",
        camera_id="cam-3",
        detected_at=detected_at,
        extension=".MP4",
        content_type="video/mp4",
        stem="evidence",
    )
    assert url.endswith("/evidence.mp4")
