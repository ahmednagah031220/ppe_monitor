"""
Inference consumer worker.

Dequeues frame jobs from Redis and POSTs them to the inference service.
On violation detected → POSTs structured violation to Express backend.

This runs alongside the stream manager in the same process.
"""

import asyncio
import base64
import json
from datetime import datetime, timezone

import httpx

from config.settings import backend_auth_headers, settings
from queue.publisher import frame_queue


class InferenceWorker:
    """
    Polls Redis for frame jobs and dispatches to inference service.
    Runs N concurrent workers (default: 2) to handle burst load.
    """

    def __init__(self, concurrency: int):
        self.concurrency = max(1, concurrency)
        self._running = False
        self._tasks: list[asyncio.Task] = []

    async def start(self) -> None:
        self._running = True
        for i in range(self.concurrency):
            task = asyncio.create_task(self._worker_loop(i), name=f"inference-worker-{i}")
            self._tasks.append(task)
        print(f"[worker] {self.concurrency} inference worker(s) started ✓")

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
                # BRPOP blocks up to 2s waiting for a job
                result = await frame_queue._redis.brpop(f"bull:{queue}:wait", timeout=settings.redis_brpop_timeout_sec)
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
                print(f"[worker-{worker_id}] Unexpected error: {e}")
                await asyncio.sleep(settings.worker_error_sleep_sec)

    async def _fetch_job(self, job_id: str) -> dict | None:
        queue   = settings.frame_queue_name
        job_key = f"bull:{queue}:{job_id}"
        raw     = await frame_queue._redis.hgetall(job_key)
        if not raw:
            return None
        return {
            k.decode(): json.loads(v.decode())
            for k, v in raw.items()
        }

    # ── Job processing ────────────────────────────────────────────────────────
    async def _process_job(self, job_id: str, job: dict) -> None:
        data = job.get("data", {})
        camera_id    = data.get("camera_id", "unknown")
        timestamp    = data.get("timestamp", datetime.now(timezone.utc).isoformat())
        required_ppe = data.get("required_ppe", ["helmet", "vest"])
        zone_id      = data.get("zone_id")
        frame_b64    = data.get("frame_b64", "")

        if not frame_b64:
            print(f"[worker] Job {job_id[:8]} has no frame data, skipping")
            return

        jpeg_bytes = base64.b64decode(frame_b64)

        try:
            result = await self._call_inference(
                jpeg_bytes=jpeg_bytes,
                camera_id=camera_id,
                timestamp=timestamp,
                required_ppe=required_ppe,
            )
        except Exception as e:
            print(f"[worker] Inference call failed for job {job_id[:8]}: {e}")
            await self._mark_failed(job_id, str(e))
            return

        await self._mark_complete(job_id)

        # Forward violations to Express backend
        violations = [d for d in result.get("detections", []) if d.get("violation")]
        if violations:
            await self._report_violation(
                camera_id=camera_id,
                zone_id=zone_id,
                timestamp=timestamp,
                detections=result["detections"],
                snapshot_url=result.get("snapshot_url"),
            )

    # ── Inference API call ────────────────────────────────────────────────────
    async def _call_inference(
        self,
        jpeg_bytes: bytes,
        camera_id: str,
        timestamp: str,
        required_ppe: list[str],
    ) -> dict:
        async with httpx.AsyncClient(timeout=settings.inference_request_timeout_sec) as client:
            resp = await client.post(
                f"{settings.inference_url}/detect",
                files={"frame": ("frame.jpg", jpeg_bytes, "image/jpeg")},
                data={
                    "camera_id":    camera_id,
                    "timestamp":    timestamp,
                    "required_ppe": ",".join(required_ppe),
                },
            )
            resp.raise_for_status()
            return resp.json()

    # ── Backend reporting ─────────────────────────────────────────────────────
    async def _report_violation(
        self,
        camera_id: str,
        zone_id: str | None,
        timestamp: str,
        detections: list[dict],
        snapshot_url: str | None,
    ) -> None:
        """POST violation to Express backend."""
        # Aggregate missing PPE across all violating persons
        all_missing: set[str] = set()
        max_confidence = 0.0
        for d in detections:
            if d.get("violation"):
                all_missing.update(d.get("missing_ppe", []))
                max_confidence = max(max_confidence, d.get("confidence", 0))

        payload = {
            "camera_id":    camera_id,
            "zone_id":      zone_id,
            "missing_ppe":  list(all_missing),
            "snapshot_url": snapshot_url,
            "confidence":   round(max_confidence, 3),
            "detected_at":  timestamp,
        }

        headers = backend_auth_headers()

        try:
            async with httpx.AsyncClient(timeout=settings.backend_report_timeout_sec) as client:
                resp = await client.post(
                    f"{settings.backend_url}/violations",
                    json=payload,
                    headers=headers,
                )
                if resp.status_code in (200, 201):
                    print(f"[worker] Violation reported → {list(all_missing)}")
                else:
                    print(f"[worker] Backend rejected violation [{resp.status_code}]: {resp.text}")
        except Exception as e:
            print(f"[worker] Failed to report violation: {e}")

    # ── Job state updates ─────────────────────────────────────────────────────
    async def _mark_complete(self, job_id: str) -> None:
        queue   = settings.frame_queue_name
        job_key = f"bull:{queue}:{job_id}"
        await frame_queue._redis.hset(
            job_key, "finishedOn", json.dumps(int(asyncio.get_event_loop().time() * 1000))
        )
        # Move to completed set (BullMQ compatible)
        await frame_queue._redis.lpush(f"bull:{queue}:completed", job_id)

    async def _mark_failed(self, job_id: str, reason: str) -> None:
        queue   = settings.frame_queue_name
        job_key = f"bull:{queue}:{job_id}"
        await frame_queue._redis.hset(job_key, "failedReason", json.dumps(reason))
        await frame_queue._redis.lpush(f"bull:{queue}:failed", job_id)
