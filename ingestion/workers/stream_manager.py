import asyncio
import time
from collections.abc import Callable
from datetime import datetime, timezone

import httpx
import numpy as np

from config.models import Camera
from config.settings import backend_auth_headers, settings
from frame_queue.publisher import frame_queue
from streams.rtsp_reader import ConnectionHealthCallback, encode_frame_jpeg
from streams.stream_reader import StreamReader
from streams.video_sources import RTSPStreamSource, build_single_source
from utils.camera_reporter import report_camera_connections
from utils.logger import get_logger
from utils.pipeline_state import set_connected_camera_count, set_pipeline_idle

log = get_logger("ingestion.manager")


class StreamManager:
    def __init__(
        self,
        rtsp_reader_factory: Callable[..., StreamReader] | None = None,
    ):
        self._rtsp_reader_factory = rtsp_reader_factory or RTSPStreamSource
        self._sources: dict[str, StreamReader] = {}
        self._poll_task: asyncio.Task | None = None
        self._cached_queue_depth: int = 0
        self._last_queue_check_monotonic: float = 0.0
        self._next_allowed_frame_at: dict[str, float] = {}
        self._inference_latency_ms: float = 250.0
        self._global_confidence_min: float | None = None
        self._last_rtsp_camera_ids_sig: str | None = None
        self._connection_state: dict[str, str] = {}
        self._last_frame_at: dict[str, str] = {}
        self._connection_errors: dict[str, str | None] = {}
        self._report_task: asyncio.Task | None = None
        self._pipeline_idle: bool = False
        self._configured_camera_ids: set[str] = set()

    def heartbeat_meta(self) -> dict[str, object]:
        connected = sum(1 for s in self._connection_state.values() if s == "connected")
        return {
            "source": settings.video_source,
            "pipeline_idle": self._pipeline_idle,
            "connected_cameras": connected,
            "configured_cameras": len(self._configured_camera_ids),
        }

    async def start(self) -> None:
        await frame_queue.connect()
        await self._refresh_global_confidence_min()
        if settings.video_source == "rtsp":
            await self._sync_rtsp_cameras()
            self._poll_task = asyncio.create_task(self._poll_loop())
        else:
            await self._start_non_rtsp_source()
            await self._update_pipeline_idle(non_rtsp=True)
        log.info("stream manager started")

    async def stop(self) -> None:
        if self._poll_task:
            self._poll_task.cancel()
        if self._report_task:
            self._report_task.cancel()

        await asyncio.gather(
            *[source.stop() for source in self._sources.values()],
            return_exceptions=True,
        )
        self._sources.clear()
        await frame_queue.disconnect()
        log.info("stream manager stopped")

    async def _poll_loop(self) -> None:
        while True:
            await asyncio.sleep(settings.camera_poll_interval)
            try:
                await self._refresh_global_confidence_min()
                await self._sync_rtsp_cameras()
            except Exception as e:
                log.warning("camera sync error: %s", e)

    async def _refresh_global_confidence_min(self) -> None:
        headers = backend_auth_headers()
        try:
            async with httpx.AsyncClient(timeout=settings.backend_fetch_timeout_sec) as client:
                resp = await client.get(
                    f"{settings.backend_url}/system/settings/confidence-min",
                    headers=headers,
                )
                resp.raise_for_status()
                payload = resp.json()
        except Exception as error:
            if self._global_confidence_min is None:
                log.warning(
                    "could not fetch global confidence_min (%s); falling back to per-detector default",
                    error,
                )
            return
        raw = payload.get("value") if isinstance(payload, dict) else None
        try:
            value = float(raw) if raw is not None else None
        except (TypeError, ValueError):
            value = None
        if value is None:
            return
        clamped = max(0.05, min(1.0, value))
        if clamped != self._global_confidence_min:
            log.info("global confidence_min refreshed: %.3f", clamped)
        self._global_confidence_min = clamped

    def _effective_confidence(self, camera_value: float | None) -> float | None:
        if camera_value is not None:
            try:
                return max(0.05, min(1.0, float(camera_value)))
            except (TypeError, ValueError):
                pass
        return self._global_confidence_min

    async def _sync_rtsp_cameras(self) -> None:
        cameras = await self._fetch_cameras()
        self._configured_camera_ids = {c.id for c in cameras}
        active_ids = set(self._configured_camera_ids)

        removed = set(self._sources) - active_ids
        for cam_id in removed:
            log.info("removing camera %s", cam_id)
            await self._sources[cam_id].stop()
            del self._sources[cam_id]
            self._connection_state.pop(cam_id, None)
            self._last_frame_at.pop(cam_id, None)
            self._connection_errors.pop(cam_id, None)

        if not cameras:
            await self._update_pipeline_idle()
            self._schedule_connection_report()
            return

        for cam in cameras:
            if cam.id not in self._sources:
                await self._start_rtsp_source(cam)
            elif self._connection_state.get(cam.id) is None:
                self._connection_state[cam.id] = "disconnected"

        await self._update_pipeline_idle()
        self._schedule_connection_report()

    async def _fetch_cameras(self) -> list[Camera]:
        headers = backend_auth_headers()
        async with httpx.AsyncClient(timeout=settings.backend_fetch_timeout_sec) as client:
            resp = await client.get(
                f"{settings.backend_url}/cameras?status=active",
                headers=headers,
            )
            resp.raise_for_status()
            raw_cameras = resp.json()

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
        cameras: list[Camera] = []
        for camera_row in raw_cameras:
            if not camera_row.get("rtsp_url"):
                continue
            if not camera_row.get("zone_id"):
                continue
            zone = zones.get(camera_row.get("zone_id"), {})
            if zone and zone.get("is_active") is False:
                continue
            cameras.append(Camera(
                id=camera_row["id"],
                name=camera_row["name"],
                rtsp_url=camera_row["rtsp_url"],
                inference_fps=camera_row.get("inference_fps", 1),
                detection_confidence=camera_row.get("detection_confidence"),
                zone_id=camera_row.get("zone_id"),
                required_ppe=zone.get("required_ppe", default_required_ppe),
                status=camera_row.get("status", "active"),
            ))
        sig = ",".join(sorted(c.id for c in cameras))
        if sig != self._last_rtsp_camera_ids_sig:
            self._last_rtsp_camera_ids_sig = sig
            log.info("synced %s active camera(s) from backend", len(cameras))
        return cameras

    def _schedule_connection_report(self) -> None:
        if self._report_task and not self._report_task.done():
            return
        self._report_task = asyncio.create_task(self._debounced_report())

    async def _debounced_report(self) -> None:
        await asyncio.sleep(settings.connection_report_debounce_sec)
        await self._flush_connection_reports()

    async def _flush_connection_reports(self) -> None:
        if settings.video_source != "rtsp":
            return
        reports: list[dict] = []
        for camera_id in self._configured_camera_ids:
            status = self._connection_state.get(camera_id, "disconnected")
            reports.append({
                "camera_id": camera_id,
                "connection_status": status,
                "error": self._connection_errors.get(camera_id),
                "last_frame_at": self._last_frame_at.get(camera_id),
            })
        if reports:
            await report_camera_connections(reports)

    def _make_health_callback(self, camera_id: str) -> ConnectionHealthCallback:
        async def on_health(status: str | None, error: str | None) -> None:
            mapped = status if status in ("connected", "disconnected", "unreachable") else "disconnected"
            prev = self._connection_state.get(camera_id)
            self._connection_state[camera_id] = mapped
            self._connection_errors[camera_id] = error
            if mapped == "connected":
                self._last_frame_at[camera_id] = datetime.now(timezone.utc).isoformat()
            if prev != mapped:
                log.info("camera %s connection: %s -> %s", camera_id[:8], prev, mapped)
                await self._update_pipeline_idle()
                self._schedule_connection_report()

        return on_health

    async def _update_pipeline_idle(self, non_rtsp: bool = False) -> None:
        if non_rtsp:
            idle = False
            connected = 1
        else:
            connected = sum(
                1 for cid in self._configured_camera_ids
                if self._connection_state.get(cid) == "connected"
            )
            idle = len(self._configured_camera_ids) == 0 or connected == 0

        if idle != self._pipeline_idle:
            self._pipeline_idle = idle
            log.info(
                "pipeline %s (%s connected / %s configured)",
                "idle" if idle else "active",
                connected,
                len(self._configured_camera_ids),
            )

        await set_pipeline_idle(frame_queue._redis, idle)
        await set_connected_camera_count(frame_queue._redis, connected)

    async def _start_non_rtsp_source(self) -> None:
        camera_id = settings.video_camera_id
        zone_id = settings.video_zone_id
        inference_fps = 1
        fallback_camera: dict = {}
        try:
            fallback_camera = await self._fetch_any_active_camera()
            camera_id = fallback_camera.get("id") or camera_id
            zone_id = fallback_camera.get("zone_id") or zone_id
            if fallback_camera.get("inference_fps") is not None:
                inference_fps = int(fallback_camera["inference_fps"])
        except Exception as error:
            log.warning("could not fetch fallback active camera id: %s", error)

        required_ppe = [
            item.strip().lower()
            for item in settings.default_required_ppe.split(",")
            if item.strip()
        ]

        async def on_frame(frame: np.ndarray, timestamp: str) -> None:
            camera = Camera(
                id=camera_id,
                name=f"{settings.video_source.upper()} source",
                rtsp_url=settings.rtsp_url or "n/a",
                inference_fps=max(1, min(5, inference_fps)),
                detection_confidence=fallback_camera.get("detection_confidence"),
                zone_id=zone_id,
                required_ppe=required_ppe,
                status="active",
            )
            await self._handle_frame(camera, frame, timestamp)

        source = build_single_source(on_frame)
        self._sources[camera_id] = source
        self._connection_state[camera_id] = "connected"
        await source.start()
        log.info("started %s source", settings.video_source)

    async def _fetch_any_active_camera(self) -> dict:
        headers = backend_auth_headers()
        async with httpx.AsyncClient(timeout=settings.backend_fetch_timeout_sec) as client:
            resp = await client.get(
                f"{settings.backend_url}/cameras?status=active",
                headers=headers,
            )
            resp.raise_for_status()
            cameras = resp.json()
        if isinstance(cameras, list) and cameras:
            return cameras[0]
        return {}

    async def _start_rtsp_source(self, cam: Camera) -> None:
        async def on_frame(frame: np.ndarray, timestamp: str) -> None:
            self._connection_state[cam.id] = "connected"
            self._last_frame_at[cam.id] = timestamp
            self._connection_errors[cam.id] = None
            await self._handle_frame(cam, frame, timestamp)

        source = self._rtsp_reader_factory(
            camera_id=cam.id,
            rtsp_url=cam.rtsp_url,
            fps=None,
            on_frame=on_frame,
            on_health=self._make_health_callback(cam.id),
        )
        self._sources[cam.id] = source
        self._connection_state.setdefault(cam.id, "disconnected")
        await source.start()
        log.info("started RTSP reader for '%s'", cam.name)

    async def _handle_frame(
        self,
        cam: Camera,
        frame: np.ndarray,
        timestamp: str,
    ) -> None:
        try:
            now = time.monotonic()
            if now - self._last_queue_check_monotonic >= 0.5:
                self._cached_queue_depth = await frame_queue.queue_length()
                latency_raw = await frame_queue._redis.get("ppe:inference:latency_ms")
                if latency_raw:
                    try:
                        self._inference_latency_ms = max(1.0, float(latency_raw))
                    except ValueError:
                        pass
                self._last_queue_check_monotonic = now
            if self._cached_queue_depth >= settings.max_frame_queue_depth:
                log.debug(
                    "[%s] dropped frame (queue depth %s >= %s)",
                    cam.name,
                    self._cached_queue_depth,
                    settings.max_frame_queue_depth,
                )
                return
            pressure = self._cached_queue_depth / max(1, settings.max_frame_queue_depth)
            pressure = max(0.0, min(1.0, pressure))
            max_fps = settings.adaptive_throttle_max_fps
            min_fps = settings.adaptive_throttle_min_fps
            queue_target_fps = max_fps - int((max_fps - min_fps) * pressure)
            queue_target_fps = max(min_fps, min(max_fps, queue_target_fps))
            latency_target_fps = max(
                min_fps,
                min(max_fps, int(1000.0 / max(1.0, self._inference_latency_ms))),
            )
            target_fps = min(queue_target_fps, latency_target_fps)
            if now < self._next_allowed_frame_at.get(cam.id, 0.0):
                return
            self._next_allowed_frame_at[cam.id] = now + (1.0 / max(1, target_fps))
            jpeg = encode_frame_jpeg(frame)
            effective_confidence = self._effective_confidence(cam.detection_confidence)
            job_id = await frame_queue.enqueue_frame(
                camera_id=cam.id,
                jpeg_bytes=jpeg,
                timestamp=timestamp,
                required_ppe=cam.required_ppe,
                zone_id=cam.zone_id,
                detection_confidence=effective_confidence,
            )
            self._cached_queue_depth += 1
            log.debug(
                "[%s] enqueued job %s — queue depth: %s (throttle target: %s fps, latency ewma: %.1fms)",
                cam.name,
                job_id[:8],
                self._cached_queue_depth,
                target_fps,
                self._inference_latency_ms,
            )
        except Exception as e:
            log.warning("[%s] enqueue error: %s", cam.name, e)
