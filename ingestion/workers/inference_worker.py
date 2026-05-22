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
from datetime import datetime, timezone

from config.settings import settings
from frame_queue.publisher import frame_queue
from utils.logger import get_logger
from utils.pipeline_state import get_pipeline_idle
from workers.inference_client import post_detect_frame
from workers.violation_reporter import ViolationReporter

log = get_logger("ingestion.worker")


class InferenceWorker:
    """Polls Redis for frame jobs and dispatches to inference service.

    Runs N concurrent workers (default: 4) to handle burst load.
    """

    def __init__(self, concurrency: int):
        self.concurrency = max(1, concurrency)
        self._running = False
        self._tasks: list[asyncio.Task] = []
        self._reporter = ViolationReporter()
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

    async def _worker_loop(self, worker_id: int) -> None:
        queue = settings.frame_queue_name

        while self._running:
            try:
                if await get_pipeline_idle(frame_queue._redis):
                    await asyncio.sleep(settings.worker_idle_poll_sec)
                    continue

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
        return {k.decode(): json.loads(v.decode()) for k, v in raw.items()}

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
            result = await post_detect_frame(
                jpeg_bytes,
                camera_id=camera_id,
                timestamp=timestamp,
                required_ppe=required_ppe,
                detection_confidence=detection_confidence,
                zone_id=zone_id,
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
            await self._reporter.report_started_events(
                camera_id=camera_id,
                zone_id=zone_id,
                events=started_events,
            )

        finalized_events = result.get("finalized_events", []) or []
        if finalized_events:
            await self._reporter.report_finalized_events(finalized_events)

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
