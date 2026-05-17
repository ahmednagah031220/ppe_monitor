"""
RTSP stream reader.

Uses ffmpeg subprocess pipe (same approach as cctv_viewer.py) —
proven to work with this Hikvision DVR's H.264/H.265 streams.
Extracts one frame every (1 / inference_fps) seconds.
"""

import asyncio
import subprocess
import time
from datetime import datetime, timezone
from typing import Callable, Awaitable

import cv2
import numpy as np

from config.settings import settings
from utils.logger import get_logger

log = get_logger("ingestion.rtsp")

# Frame dimensions to decode at (matches inference service expectations)
DECODE_W = 1280
DECODE_H = 720


def _build_ffmpeg_cmd(rtsp_url: str) -> list[str]:
    return [
        "ffmpeg",
        "-loglevel", "error",
        "-rtsp_transport", "tcp",
        "-fflags", "nobuffer+discardcorrupt",
        "-flags", "low_delay",
        "-probesize", "32",
        "-analyzeduration", "0",
        "-reorder_queue_size", "0",
        "-i", rtsp_url,
        "-map", "0:v:0",
        "-vf", f"scale={DECODE_W}:{DECODE_H}",
        "-pix_fmt", "bgr24",
        "-vcodec", "rawvideo",
        "-an",
        "-f", "rawvideo",
        "pipe:1",
    ]


FrameCallback = Callable[[np.ndarray, str], Awaitable[None]]


class RTSPReader:
    """
    Reads frames from an RTSP stream and calls `on_frame` at the target FPS.

    Args:
        camera_id:    UUID of the camera record
        rtsp_url:     Full RTSP URL
        fps:          Frames per second to sample (1–5)
        on_frame:     Async callback(frame: np.ndarray, timestamp: str)
    """

    def __init__(
        self,
        camera_id: str,
        rtsp_url: str,
        fps: int | None,
        on_frame: FrameCallback,
    ):
        self.camera_id = camera_id
        self.rtsp_url  = rtsp_url
        self.fps       = max(1, int(fps)) if fps else None
        self.on_frame  = on_frame
        self._running  = False
        self._task: asyncio.Task | None = None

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
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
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

    async def _run(self) -> None:
        frame_bytes  = DECODE_W * DECODE_H * 3
        effective_fps = self.fps or self._detect_native_fps()
        interval = 1.0 / max(1, effective_fps)  # seconds between sampled frames

        while self._running:
            log.debug("connecting camera_id=%s", self.camera_id)
            proc = await asyncio.create_subprocess_exec(
                *_build_ffmpeg_cmd(self.rtsp_url),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )

            log.debug("stream open camera_id=%s sampling_fps=%s", self.camera_id, effective_fps)
            last_sampled = 0.0

            try:
                while self._running:
                    raw = await proc.stdout.readexactly(frame_bytes)

                    now = time.monotonic()
                    if now - last_sampled < interval:
                        continue                    # skip — too soon
                    last_sampled = now

                    frame = np.frombuffer(raw, dtype=np.uint8).reshape(
                        (DECODE_H, DECODE_W, 3)
                    )
                    ts = datetime.now(timezone.utc).isoformat()

                    try:
                        await self.on_frame(frame.copy(), ts)
                    except Exception as e:
                        log.warning("on_frame error camera_id=%s: %s", self.camera_id, e)

            except asyncio.IncompleteReadError:
                log.debug("stream ended camera_id=%s, reconnecting", self.camera_id)
            except asyncio.CancelledError:
                break
            except Exception as e:
                log.warning("stream error camera_id=%s: %s, reconnecting", self.camera_id, e)
            finally:
                proc.terminate()
                try:
                    await asyncio.wait_for(proc.wait(), timeout=settings.stream_graceful_shutdown_timeout_sec)
                except asyncio.TimeoutError:
                    proc.kill()

            if self._running:
                await asyncio.sleep(settings.rtsp_reconnect_delay)

        log.debug("stopped camera_id=%s", self.camera_id)


def encode_frame_jpeg(frame: np.ndarray, quality: int = 80) -> bytes:
    """Encode BGR numpy frame to JPEG bytes."""
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        raise RuntimeError("JPEG encode failed")
    return buf.tobytes()
