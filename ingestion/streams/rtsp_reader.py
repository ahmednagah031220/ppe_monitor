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
        fps: int,
        on_frame: FrameCallback,
    ):
        self.camera_id = camera_id
        self.rtsp_url  = rtsp_url
        self.fps       = max(1, min(fps, 5))
        self.on_frame  = on_frame
        self._running  = False
        self._task: asyncio.Task | None = None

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
        interval     = 1.0 / self.fps          # seconds between sampled frames

        while self._running:
            print(f"[stream:{self.camera_id}] Connecting to {self.rtsp_url}")
            proc = await asyncio.create_subprocess_exec(
                *_build_ffmpeg_cmd(self.rtsp_url),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )

            print(f"[stream:{self.camera_id}] Stream open ✓  ({self.fps} fps sampling)")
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
                        print(f"[stream:{self.camera_id}] on_frame error: {e}")

            except asyncio.IncompleteReadError:
                print(f"[stream:{self.camera_id}] Stream ended, reconnecting…")
            except asyncio.CancelledError:
                break
            except Exception as e:
                print(f"[stream:{self.camera_id}] Error: {e}, reconnecting…")
            finally:
                proc.terminate()
                try:
                    await asyncio.wait_for(proc.wait(), timeout=settings.stream_graceful_shutdown_timeout_sec)
                except asyncio.TimeoutError:
                    proc.kill()

            if self._running:
                await asyncio.sleep(settings.rtsp_reconnect_delay)

        print(f"[stream:{self.camera_id}] Stopped.")


def encode_frame_jpeg(frame: np.ndarray, quality: int = 80) -> bytes:
    """Encode BGR numpy frame to JPEG bytes."""
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        raise RuntimeError("JPEG encode failed")
    return buf.tobytes()
