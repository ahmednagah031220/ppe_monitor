"""
Stream manager.

- Fetches active cameras from the Express backend
- Starts an RTSPReader per camera
- Re-syncs every `camera_poll_interval` seconds (picks up new/deleted cameras)
- On each sampled frame: encodes JPEG → enqueues to Redis
"""

import asyncio
import json

import httpx
import numpy as np

from config.models import Camera
from config.settings import backend_auth_headers, settings
from queue.publisher import frame_queue
from streams.rtsp_reader import RTSPReader, encode_frame_jpeg


class StreamManager:
    def __init__(self):
        self._readers: dict[str, RTSPReader] = {}   # camera_id → reader
        self._poll_task: asyncio.Task | None = None

    # ── Lifecycle ──────────────────────────────────────────────────────────────
    async def start(self) -> None:
        await frame_queue.connect()
        await self._sync_cameras()
        self._poll_task = asyncio.create_task(self._poll_loop())
        print("[manager] Stream manager started ✓")

    async def stop(self) -> None:
        if self._poll_task:
            self._poll_task.cancel()

        await asyncio.gather(
            *[r.stop() for r in self._readers.values()],
            return_exceptions=True,
        )
        self._readers.clear()
        await frame_queue.disconnect()
        print("[manager] Stream manager stopped.")

    # ── Camera sync ───────────────────────────────────────────────────────────
    async def _poll_loop(self) -> None:
        while True:
            await asyncio.sleep(settings.camera_poll_interval)
            try:
                await self._sync_cameras()
            except Exception as e:
                print(f"[manager] Camera sync error: {e}")

    async def _sync_cameras(self) -> None:
        cameras = await self._fetch_cameras()
        active_ids = {c.id for c in cameras}

        # Stop readers for removed cameras
        removed = set(self._readers) - active_ids
        for cam_id in removed:
            print(f"[manager] Removing camera {cam_id}")
            await self._readers[cam_id].stop()
            del self._readers[cam_id]

        # Start readers for new cameras
        for cam in cameras:
            if cam.id not in self._readers:
                await self._start_reader(cam)

    async def _fetch_cameras(self) -> list[Camera]:
        """
        Fetch active cameras (with their zone's required_ppe) from Express backend.
        Falls back to env-defined cameras if backend is unreachable.
        """
        headers = backend_auth_headers()

        try:
            async with httpx.AsyncClient(timeout=settings.backend_fetch_timeout_sec) as client:
                # Fetch cameras
                resp = await client.get(
                    f"{settings.backend_url}/cameras?status=active",
                    headers=headers,
                )
                resp.raise_for_status()
                raw_cameras = resp.json()

                # Fetch zones to resolve required_ppe
                zones_resp = await client.get(
                    f"{settings.backend_url}/zones",
                    headers=headers,
                )
                zones_resp.raise_for_status()
                zones = {z["id"]: z for z in zones_resp.json()}

            default_required_ppe = [
                item.strip().lower()
                for item in settings.default_required_ppe.split(",")
                if item.strip()
            ]
            cameras = []
            for c in raw_cameras:
                if not c.get("rtsp_url"):
                    continue   # image-upload-only camera, skip

                zone = zones.get(c.get("zone_id"), {})
                cameras.append(Camera(
                    id=c["id"],
                    name=c["name"],
                    rtsp_url=c["rtsp_url"],
                    inference_fps=c.get("inference_fps", 1),
                    zone_id=c.get("zone_id"),
                    required_ppe=zone.get("required_ppe", default_required_ppe),
                    status=c.get("status", "active"),
                ))

            print(f"[manager] Synced {len(cameras)} active camera(s) from backend")
            return cameras

        except Exception as e:
            print(f"[manager] Could not reach backend ({e}), using fallback cameras")
            return self._fallback_cameras()

    @staticmethod
    def _fallback_cameras() -> list[Camera]:
        """
        Fallback cameras for local dev without a running backend.
        Configured via FALLBACK_CAMERAS_JSON env (JSON array), empty by default.
        """
        raw = settings.fallback_cameras_json.strip()
        if not raw:
            return []
        try:
            payload = json.loads(raw)
            if not isinstance(payload, list):
                return []
            cameras: list[Camera] = []
            for item in payload:
                if not isinstance(item, dict):
                    continue
                cameras.append(Camera(**item))
            return cameras
        except Exception as e:
            print(f"[manager] Invalid FALLBACK_CAMERAS_JSON: {e}")
            return []

    # ── Reader management ─────────────────────────────────────────────────────
    async def _start_reader(self, cam: Camera) -> None:
        async def on_frame(frame: np.ndarray, timestamp: str) -> None:
            await self._handle_frame(cam, frame, timestamp)

        reader = RTSPReader(
            camera_id=cam.id,
            rtsp_url=cam.rtsp_url,
            fps=cam.inference_fps,
            on_frame=on_frame,
        )
        self._readers[cam.id] = reader
        await reader.start()
        print(f"[manager] Started reader for '{cam.name}' @ {cam.inference_fps} fps")

    async def _handle_frame(
        self,
        cam: Camera,
        frame: np.ndarray,
        timestamp: str,
    ) -> None:
        """Encode frame to JPEG and push to Redis queue."""
        try:
            jpeg = encode_frame_jpeg(frame)
            job_id = await frame_queue.enqueue_frame(
                camera_id=cam.id,
                jpeg_bytes=jpeg,
                timestamp=timestamp,
                required_ppe=cam.required_ppe,
                zone_id=cam.zone_id,
            )
            q_len = await frame_queue.queue_length()
            print(f"[manager] [{cam.name}] Enqueued job {job_id[:8]} — queue depth: {q_len}")
        except Exception as e:
            print(f"[manager] [{cam.name}] Enqueue error: {e}")
