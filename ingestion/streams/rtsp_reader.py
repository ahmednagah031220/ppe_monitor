"""
RTSP stream reader with connectivity probing, frame health, and backoff reconnects.
"""

import asyncio
import subprocess
import time
from datetime import datetime, timezone
from typing import Awaitable, Callable

import cv2
import numpy as np

from config.settings import settings
from utils.logger import get_logger

log = get_logger("ingestion.rtsp")

DECODE_W = 1280
DECODE_H = 720

ConnectionHealthCallback = Callable[[str, str | None], Awaitable[None]]
FrameCallback = Callable[[np.ndarray, str], Awaitable[None]]


def _build_ffmpeg_cmd(rtsp_url: str) -> list[str]:
    return [
        "ffmpeg",
        "-loglevel",
        "error",
        "-rtsp_transport",
        "tcp",
        "-fflags",
        "nobuffer+discardcorrupt",
        "-flags",
        "low_delay",
        "-probesize",
        "32",
        "-analyzeduration",
        "0",
        "-reorder_queue_size",
        "0",
        "-i",
        rtsp_url,
        "-map",
        "0:v:0",
        "-vf",
        f"scale={DECODE_W}:{DECODE_H}",
        "-pix_fmt",
        "bgr24",
        "-vcodec",
        "rawvideo",
        "-an",
        "-f",
        "rawvideo",
        "pipe:1",
    ]


def probe_rtsp_stream(rtsp_url: str, timeout_sec: float | None = None) -> bool:
    """Lightweight reachability check before starting a long-lived ffmpeg process."""
    timeout = timeout_sec if timeout_sec is not None else settings.rtsp_probe_timeout_sec
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-rtsp_transport",
        "tcp",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_type",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        rtsp_url,
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return result.returncode == 0 and "video" in (result.stdout or "").lower()
    except Exception:
        return False


class RTSPReader:
    def __init__(
        self,
        camera_id: str,
        rtsp_url: str,
        fps: int | None,
        on_frame: FrameCallback,
        on_health: ConnectionHealthCallback | None = None,
    ):
        self.camera_id = camera_id
        self.rtsp_url = rtsp_url
        self.fps = max(1, int(fps)) if fps else None
        self.on_frame = on_frame
        self.on_health = on_health
        self._running = False
        self._task: asyncio.Task | None = None
        self._last_frame_monotonic = 0.0
        self._reconnect_attempt = 0

    def _detect_native_fps(self) -> int:
        cmd = [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=avg_frame_rate",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            self.rtsp_url,
        ]
        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=settings.rtsp_probe_timeout_sec,
            )
            if result.returncode != 0:
                return 5
            value = result.stdout.strip()
            if not value:
                return 5
            if "/" in value:
                n, d = value.split("/", 1)
                num = float(n)
                den = float(d)
                if den <= 0:
                    return 5
                fps = int(round(num / den))
            else:
                fps = int(round(float(value)))
            return max(1, fps)
        except Exception:
            return 5

    async def _emit_health(self, status: str, error: str | None = None) -> None:
        if not self.on_health:
            return
        try:
            await self.on_health(status, error)
        except Exception as exc:
            log.warning("on_health error camera_id=%s: %s", self.camera_id, exc)

    async def start(self) -> None:
        self._running = True
        self._task = asyncio.create_task(self._run(), name=f"stream-{self.camera_id}")

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    def _backoff_seconds(self) -> float:
        base = float(settings.rtsp_reconnect_delay)
        cap = float(settings.rtsp_reconnect_max_delay_sec)
        delay = min(cap, base * (2 ** min(self._reconnect_attempt, 6)))
        return delay

    async def _run(self) -> None:
        frame_bytes = DECODE_W * DECODE_H * 3
        frame_timeout = float(settings.rtsp_frame_timeout_sec)

        while self._running:
            if not probe_rtsp_stream(self.rtsp_url):
                self._reconnect_attempt += 1
                await self._emit_health("unreachable", "RTSP probe failed")
                await asyncio.sleep(self._backoff_seconds())
                continue

            effective_fps = self.fps or self._detect_native_fps()
            interval = 1.0 / max(1, effective_fps)
            await self._emit_health("disconnected", None)

            proc = await asyncio.create_subprocess_exec(
                *_build_ffmpeg_cmd(self.rtsp_url),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )

            last_sampled = 0.0
            self._last_frame_monotonic = 0.0
            got_frame = False

            try:
                while self._running:
                    try:
                        raw = await asyncio.wait_for(
                            proc.stdout.readexactly(frame_bytes),
                            timeout=frame_timeout,
                        )
                    except asyncio.TimeoutError:
                        await self._emit_health("disconnected", "No frames within timeout")
                        break

                    now = time.monotonic()
                    self._last_frame_monotonic = now
                    if not got_frame:
                        got_frame = True
                        self._reconnect_attempt = 0
                        await self._emit_health("connected", None)

                    if now - last_sampled < interval:
                        continue
                    last_sampled = now

                    frame = np.frombuffer(raw, dtype=np.uint8).reshape((DECODE_H, DECODE_W, 3))
                    ts = datetime.now(timezone.utc).isoformat()
                    try:
                        await self.on_frame(frame.copy(), ts)
                    except Exception as exc:
                        log.warning("on_frame error camera_id=%s: %s", self.camera_id, exc)

            except asyncio.IncompleteReadError:
                await self._emit_health("disconnected", "Stream ended")
            except asyncio.CancelledError:
                break
            except Exception as exc:
                await self._emit_health("unreachable", str(exc))
            finally:
                proc.terminate()
                try:
                    await asyncio.wait_for(
                        proc.wait(),
                        timeout=settings.stream_graceful_shutdown_timeout_sec,
                    )
                except asyncio.TimeoutError:
                    proc.kill()

            if self._running:
                self._reconnect_attempt += 1
                await asyncio.sleep(self._backoff_seconds())

        await self._emit_health("disconnected", "Reader stopped")
        log.debug("stopped camera_id=%s", self.camera_id)


def encode_frame_jpeg(frame: np.ndarray, quality: int = 80) -> bytes:
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        raise RuntimeError("JPEG encode failed")
    return buf.tobytes()
