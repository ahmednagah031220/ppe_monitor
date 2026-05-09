"""Inference consumer worker.

Dequeues frame jobs from Redis and POSTs them to the inference service. The
inference service tracks each tracked person as a ViolationEvent with a
two-phase lifecycle:

* started_events  → POSTed to ``/api/violations`` immediately so the dashboard
                    sees the row + snapshot in real time.
* finalized_events → PATCHed to ``/api/violations/by-event/:event_id/media``
                     once the video clip is ready (a few seconds later).

Both phases are deduplicated by the inference-issued ``event_id`` so the same
row is created exactly once and updated exactly once with media URLs.
"""

import asyncio
import base64
import json
import time
from collections import OrderedDict
from datetime import datetime, timezone

import httpx

from config.settings import backend_auth_headers, settings
from frame_queue.publisher import frame_queue
from logging_config import get_logger

log = get_logger("ingestion.worker")

PPE_NORMALIZATION_MAP = {
    "no_helmet": "helmet",
    "no_vest": "vest",
    "no_gloves": "gloves",
    "no_goggles": "goggles",
    "no_boots": "boots",
    "no_safety_boots": "boots",
}

ALLOWED_PPE = {"helmet", "vest", "gloves", "goggles", "boots"}


def normalize_ppe_label(value: str) -> str | None:
    normalized = value.strip().lower()
    normalized = PPE_NORMALIZATION_MAP.get(normalized, normalized)
    if normalized in ALLOWED_PPE:
        return normalized
    return None


# Bound the dedup cache so a long-running process doesn't accumulate ids forever.
REPORTED_EVENT_CACHE_MAX = 4096


class InferenceWorker:
    """Polls Redis for frame jobs and dispatches to inference service.

    Runs N concurrent workers (default: 4) to handle burst load.
    """

    def __init__(self, concurrency: int):
        self.concurrency = max(1, concurrency)
        self._running = False
        self._tasks: list[asyncio.Task] = []
        # event_id -> seen_at (monotonic). Reservation happens BEFORE the POST
        # so concurrent tasks observing the same id in their /detect responses
        # do not all race past the dedup check.
        self._posted_event_ids: "OrderedDict[str, float]" = OrderedDict()
        # event_id -> seen_at; tracks events whose media PATCH has succeeded so
        # the inference replay window doesn't re-PATCH the same row.
        self._patched_event_ids: "OrderedDict[str, float]" = OrderedDict()
        self._latency_ewma_ms: float | None = None

    async def start(self) -> None:
        self._running = True
        for i in range(self.concurrency):
            task = asyncio.create_task(self._worker_loop(i), name=f"inference-worker-{i}")
            self._tasks.append(task)
        log.info("%s inference worker(s) started", self.concurrency)

    async def stop(self) -> None:
        self._running = False
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()

    # ── Worker loop ───────────────────────────────────────────────────────────
    async def _worker_loop(self, worker_id: int) -> None:
        queue = settings.frame_queue_name

        while self._running:
            try:
                result = await frame_queue._redis.brpop(
                    f"bull:{queue}:wait", timeout=settings.redis_brpop_timeout_sec
                )
                if result is None:
                    continue

                _, job_id_bytes = result
                job_id = job_id_bytes.decode()

                job_data = await self._fetch_job(job_id)
                if job_data is None:
                    continue

                await self._process_job(job_id, job_data)

            except asyncio.CancelledError:
                break
            except Exception as e:
                log.warning("worker-%s unexpected error: %s", worker_id, e)
                await asyncio.sleep(settings.worker_error_sleep_sec)

    async def _fetch_job(self, job_id: str) -> dict | None:
        queue = settings.frame_queue_name
        job_key = f"bull:{queue}:{job_id}"
        raw = await frame_queue._redis.hgetall(job_key)
        if not raw:
            return None
        return {
            k.decode(): json.loads(v.decode())
            for k, v in raw.items()
        }

    # ── Job processing ────────────────────────────────────────────────────────
    async def _process_job(self, job_id: str, job: dict) -> None:
        data = job.get("data", {})
        camera_id = data.get("camera_id", "unknown")
        timestamp = data.get("timestamp", datetime.now(timezone.utc).isoformat())
        required_ppe = data.get("required_ppe", ["helmet", "vest"])
        detection_confidence = data.get("detection_confidence")
        zone_id = data.get("zone_id")
        frame_b64 = data.get("frame_b64", "")

        if not frame_b64:
            log.debug("job %s has no frame data, skipping", job_id[:8])
            return

        jpeg_bytes = base64.b64decode(frame_b64)

        start = time.monotonic()
        try:
            result = await self._call_inference(
                jpeg_bytes=jpeg_bytes,
                camera_id=camera_id,
                timestamp=timestamp,
                required_ppe=required_ppe,
                detection_confidence=detection_confidence,
            )
        except Exception as e:
            log.warning("inference call failed for job %s: %s", job_id[:8], e)
            await self._mark_failed(job_id, str(e))
            return
        finally:
            elapsed_ms = (time.monotonic() - start) * 1000.0
            if self._latency_ewma_ms is None:
                self._latency_ewma_ms = elapsed_ms
            else:
                self._latency_ewma_ms = (self._latency_ewma_ms * 0.8) + (elapsed_ms * 0.2)
            await frame_queue._redis.set(
                "ppe:inference:latency_ms", f"{self._latency_ewma_ms:.2f}"
            )
            log.debug(
                "job %s inference latency=%.1fms ewma=%.1fms",
                job_id[:8],
                elapsed_ms,
                self._latency_ewma_ms,
            )

        await self._mark_complete(job_id)

        started_events = result.get("started_events", []) or []
        if started_events:
            await self._report_started_events(
                camera_id=camera_id,
                zone_id=zone_id,
                events=started_events,
            )

        finalized_events = result.get("finalized_events", []) or []
        if finalized_events:
            await self._report_finalized_events(events=finalized_events)

    async def _report_started_events(
        self,
        camera_id: str,
        zone_id: str | None,
        events: list[dict],
    ) -> None:
        """POST one violation per newly-opened event with the trigger snapshot.

        The inference service guarantees ``snapshot_url`` is non-null for
        anything in ``started_events``; we still defend against malformed
        replies so the realtime invariant cannot be violated by a misbehaving
        upstream.
        """
        headers = backend_auth_headers()

        for event in events:
            event_id = str(event.get("id", "")).strip()
            snapshot_url = (event.get("snapshot_url") or "").strip()
            if not event_id or not snapshot_url:
                continue
            if not self._reserve_post(event_id):
                continue

            missing: set[str] = set()
            for label in event.get("missing_ppe", []) or []:
                normalized = normalize_ppe_label(str(label))
                if normalized:
                    missing.add(normalized)
            if not missing:
                self._posted_event_ids.pop(event_id, None)
                continue

            payload = {
                "event_id": event_id,
                "camera_id": camera_id,
                "zone_id": zone_id,
                "missing_ppe": sorted(missing),
                "snapshot_url": snapshot_url,
                "confidence": round(float(event.get("confidence", 0) or 0), 3),
                "detected_at": event.get("started_at"),
            }
            try:
                async with httpx.AsyncClient(
                    timeout=settings.backend_report_timeout_sec
                ) as client:
                    resp = await client.post(
                        f"{settings.backend_url}/violations",
                        json=payload,
                        headers=headers,
                    )
                    if resp.status_code in (200, 201):
                        log.info(
                            "started event %s reported track=%s missing=%s",
                            event_id[:8],
                            event.get("track_id"),
                            sorted(missing),
                        )
                    else:
                        self._posted_event_ids.pop(event_id, None)
                        log.warning(
                            "backend rejected start event %s [%s]: %s",
                            event_id[:8],
                            resp.status_code,
                            resp.text,
                        )
            except Exception as e:
                self._posted_event_ids.pop(event_id, None)
                log.warning("failed to post start event %s: %s", event_id[:8], e)

    # ── Inference API call ────────────────────────────────────────────────────
    async def _call_inference(
        self,
        jpeg_bytes: bytes,
        camera_id: str,
        timestamp: str,
        required_ppe: list[str],
        detection_confidence: float | None = None,
    ) -> dict:
        data = {
            "camera_id": camera_id,
            "timestamp": timestamp,
            "required_ppe": ",".join(required_ppe),
        }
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

    # ── Backend reporting ─────────────────────────────────────────────────────
    async def _report_finalized_events(self, events: list[dict]) -> None:
        """PATCH media URLs onto already-created violation rows.

        The inference service replays ``finalized_events`` for ~30s after the
        recording window closes. Each event carries the original ``id`` (same
        as the one used at start), plus any of ``video_url``, ``snapshot_url``,
        ``thumbnail_url`` that have been produced. We dedupe by ``event_id``
        and skip a second PATCH attempt unless the previous one failed.
        """
        headers = backend_auth_headers()

        for event in events:
            event_id = str(event.get("id", "")).strip()
            if not event_id:
                continue
            if event_id in self._patched_event_ids:
                continue

            video_url = event.get("video_url") or None
            thumbnail_url = event.get("thumbnail_url") or None
            snapshot_url = event.get("snapshot_url") or None
            if not any((video_url, thumbnail_url, snapshot_url)):
                continue

            patch_body: dict = {}
            if video_url:
                patch_body["video_url"] = video_url
            if thumbnail_url:
                patch_body["thumbnail_url"] = thumbnail_url
            if snapshot_url:
                patch_body["snapshot_url"] = snapshot_url

            try:
                async with httpx.AsyncClient(
                    timeout=settings.backend_report_timeout_sec
                ) as client:
                    resp = await client.patch(
                        f"{settings.backend_url}/violations/by-event/"
                        f"{event_id}/media",
                        json=patch_body,
                        headers=headers,
                    )
                    if resp.status_code in (200, 204):
                        self._mark_patched(event_id)
                        log.info(
                            "event %s media patched video=%s thumb=%s",
                            event_id[:8],
                            "yes" if video_url else "no",
                            "yes" if thumbnail_url else "no",
                        )
                    elif resp.status_code == 404:
                        # Row not yet created (e.g. ingestion crashed mid-flow).
                        # Mark patched so we stop retrying — the snapshot row is
                        # the source of truth and a missing one is its problem.
                        self._mark_patched(event_id)
                        log.warning("event %s media PATCH 404 (no row); giving up", event_id[:8])
                    else:
                        log.warning(
                            "backend rejected media patch %s [%s]: %s",
                            event_id[:8],
                            resp.status_code,
                            resp.text,
                        )
            except Exception as e:
                log.warning("media patch failed for %s: %s", event_id[:8], e)

    def _reserve_post(self, event_id: str) -> bool:
        """Atomically claim an event id for the start-time POST.

        Returns ``True`` if this caller is the first to see ``event_id`` and
        should proceed. Cache is bounded so a long-running process doesn't
        accumulate ids.
        """
        if event_id in self._posted_event_ids:
            return False
        self._posted_event_ids[event_id] = time.monotonic()
        while len(self._posted_event_ids) > REPORTED_EVENT_CACHE_MAX:
            self._posted_event_ids.popitem(last=False)
        return True

    def _mark_patched(self, event_id: str) -> None:
        self._patched_event_ids[event_id] = time.monotonic()
        while len(self._patched_event_ids) > REPORTED_EVENT_CACHE_MAX:
            self._patched_event_ids.popitem(last=False)

    # ── Job state updates ─────────────────────────────────────────────────────
    async def _mark_complete(self, job_id: str) -> None:
        queue = settings.frame_queue_name
        job_key = f"bull:{queue}:{job_id}"
        await frame_queue._redis.hset(
            job_key, "finishedOn", json.dumps(int(asyncio.get_event_loop().time() * 1000))
        )
        await frame_queue._redis.lpush(f"bull:{queue}:completed", job_id)

    async def _mark_failed(self, job_id: str, reason: str) -> None:
        queue = settings.frame_queue_name
        job_key = f"bull:{queue}:{job_id}"
        await frame_queue._redis.hset(job_key, "failedReason", json.dumps(reason))
        await frame_queue._redis.lpush(f"bull:{queue}:failed", job_id)
