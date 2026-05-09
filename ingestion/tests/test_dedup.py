"""Two-phase event reporting + dedup tests for the ingestion worker.

Phase 1: ``_report_started_events`` POSTs to ``/api/violations`` with the
trigger snapshot URL and the inference event id; never duplicates per id.

Phase 2: ``_report_finalized_events`` PATCHes ``/api/violations/by-event/:id/media``
with the deferred video / thumbnail URLs once the recording window closes.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from unittest.mock import patch

import pytest


def _started_event(
    event_id: str,
    *,
    track_id: str = "trk_1",
    missing: tuple[str, ...] = ("helmet",),
    confidence: float = 0.9,
    started_at: str = "2026-01-01T00:00:00Z",
    snapshot_url: str | None = "http://snapshots/cam-1/event.jpg",
) -> dict:
    return {
        "id": event_id,
        "camera_id": "cam-1",
        "track_id": track_id,
        "started_at": started_at,
        "missing_ppe": list(missing),
        "confidence": confidence,
        "snapshot_url": snapshot_url,
    }


def _finalized_event(
    event_id: str,
    *,
    video_url: str | None = "http://snapshots/cam-1/event.mp4",
    thumbnail_url: str | None = "http://snapshots/cam-1/event_thumb.jpg",
    snapshot_url: str | None = None,
) -> dict:
    return {
        "id": event_id,
        "camera_id": "cam-1",
        "video_url": video_url,
        "thumbnail_url": thumbnail_url,
        "snapshot_url": snapshot_url,
    }


class _FakeResponse:
    def __init__(self, status_code: int = 201, text: str = "{}"):
        self.status_code = status_code
        self.text = text


class _FakeClient:
    """Captures every HTTP request without doing IO."""

    def __init__(self, *args, **kwargs):
        self.posts: list[dict] = []
        self.patches: list[dict] = []
        self.next_post_status = 201
        self.next_patch_status = 200

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, url, json=None, headers=None):
        self.posts.append({"url": url, "json": json, "headers": headers})
        return _FakeResponse(self.next_post_status)

    async def patch(self, url, json=None, headers=None):
        self.patches.append({"url": url, "json": json, "headers": headers})
        return _FakeResponse(self.next_patch_status)


@asynccontextmanager
async def _fake_factory(fake):
    yield fake


@pytest.mark.asyncio
async def test_started_event_posts_with_event_id_and_snapshot():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_started_events(
            camera_id="cam-1",
            zone_id="zone-1",
            events=[_started_event("evt-aaa")],
        )

    assert len(fake.posts) == 1
    payload = fake.posts[0]["json"]
    assert payload["event_id"] == "evt-aaa"
    assert payload["snapshot_url"] == "http://snapshots/cam-1/event.jpg"
    assert payload["camera_id"] == "cam-1"
    assert payload["zone_id"] == "zone-1"
    assert payload["missing_ppe"] == ["helmet"]


@pytest.mark.asyncio
async def test_same_event_id_only_posts_once():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_started_events(
            camera_id="cam-1",
            zone_id="zone-1",
            events=[_started_event("evt-aaa")],
        )
        # Inference replays the same started event in a later /detect response.
        await worker._report_started_events(
            camera_id="cam-1",
            zone_id="zone-1",
            events=[_started_event("evt-aaa")],
        )

    assert len(fake.posts) == 1


@pytest.mark.asyncio
async def test_started_event_without_snapshot_is_dropped():
    """Realtime invariant: never POST a violation without a snapshot URL."""
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_started_events(
            camera_id="cam-1",
            zone_id="zone-1",
            events=[_started_event("evt-no-snap", snapshot_url=None)],
        )

    assert fake.posts == []


@pytest.mark.asyncio
async def test_started_event_normalizes_legacy_ppe_labels():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_started_events(
            camera_id="cam-1",
            zone_id="zone-1",
            events=[_started_event("evt-x", missing=("no_helmet", "no_safety_boots"))],
        )

    assert len(fake.posts) == 1
    assert sorted(fake.posts[0]["json"]["missing_ppe"]) == ["boots", "helmet"]


@pytest.mark.asyncio
async def test_started_event_with_only_unknown_labels_is_dropped():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_started_events(
            camera_id="cam-1",
            zone_id="zone-1",
            events=[_started_event("evt-x", missing=("garbage_label",))],
        )

    assert fake.posts == []


@pytest.mark.asyncio
async def test_finalized_event_patches_media_to_correct_url():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_finalized_events(
            events=[_finalized_event("evt-aaa")],
        )

    assert fake.posts == []
    assert len(fake.patches) == 1
    patch_call = fake.patches[0]
    assert patch_call["url"].endswith("/violations/by-event/evt-aaa/media")
    assert patch_call["json"]["video_url"] == "http://snapshots/cam-1/event.mp4"
    assert patch_call["json"]["thumbnail_url"] == "http://snapshots/cam-1/event_thumb.jpg"


@pytest.mark.asyncio
async def test_finalized_event_skips_when_no_media_attached():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_finalized_events(
            events=[
                _finalized_event(
                    "evt-empty",
                    video_url=None,
                    thumbnail_url=None,
                    snapshot_url=None,
                )
            ],
        )

    assert fake.patches == []


@pytest.mark.asyncio
async def test_finalized_event_replay_does_not_double_patch():
    from workers.inference_worker import InferenceWorker

    worker = InferenceWorker(concurrency=1)
    fake = _FakeClient()

    with patch(
        "workers.inference_worker.httpx.AsyncClient",
        lambda *a, **kw: _fake_factory(fake),
    ):
        await worker._report_finalized_events(events=[_finalized_event("evt-aaa")])
        await worker._report_finalized_events(events=[_finalized_event("evt-aaa")])

    assert len(fake.patches) == 1
