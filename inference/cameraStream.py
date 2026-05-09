import subprocess
import threading
import numpy as np
import cv2
import time
import signal
import sys
import os

from dotenv import load_dotenv

from core.logger import get_logger

load_dotenv()

_log = get_logger("inference.camera_viewer")

# ── Config ────────────────────────────────────────────────────────────────────

def require_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def require_positive_int_env(name: str) -> int:
    value = require_env(name)
    parsed = int(value)
    if parsed <= 0:
        raise RuntimeError(f"Environment variable {name} must be > 0")
    return parsed


CAMERAS = {
    require_env("CAMERA_1_NAME"): require_env("CAMERA_1_URL"),
    require_env("CAMERA_2_NAME"): require_env("CAMERA_2_URL"),
}

TILE_W = require_positive_int_env("TILE_W")
TILE_H = require_positive_int_env("TILE_H")
FONT   = cv2.FONT_HERSHEY_SIMPLEX
# ─────────────────────────────────────────────────────────────────────────────


def build_ffmpeg_cmd(url: str, w: int, h: int) -> list:
    return [
        "ffmpeg",
        "-loglevel", "error",
        "-rtsp_transport", "tcp",       # TCP avoids SETUP 500 on this DVR
        "-fflags",         "nobuffer+discardcorrupt",
        "-flags",          "low_delay",
        "-probesize",      "32",
        "-analyzeduration","0",
        "-reorder_queue_size", "0",
        "-i", url,
        "-map",   "0:v:0",              # explicitly select video stream
        "-vf",    f"scale={w}:{h}",
        "-pix_fmt", "bgr24",
        "-vcodec", "rawvideo",
        "-an",                          # no audio
        "-f",     "rawvideo",
        "pipe:1",
    ]


class CameraStream:
    def __init__(self, name: str, url: str, w: int, h: int):
        self.name     = name
        self.url      = url
        self.w, self.h = w, h
        self.frame    = None
        self.lock     = threading.Lock()
        self.running  = True
        self._thread  = threading.Thread(target=self._capture, daemon=True)
        self._thread.start()

    def _capture(self):
        frame_bytes = self.w * self.h * 3
        while self.running:
            _log.info("[%s] connecting", self.name)
            try:
                proc = subprocess.Popen(
                    build_ffmpeg_cmd(self.url, self.w, self.h),
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,   # capture errors
                    bufsize=frame_bytes * 2,
                )
            except FileNotFoundError:
                _log.error("ffmpeg not found — install ffmpeg (e.g. apt install ffmpeg)")
                sys.exit(1)

            _log.info("[%s] stream opened", self.name)
            while self.running:
                raw = proc.stdout.read(frame_bytes)
                if len(raw) != frame_bytes:
                    err = proc.stderr.read().decode(errors="replace")
                    _log.warning("[%s] stream lost (got %s/%s bytes)", self.name, len(raw), frame_bytes)
                    if err.strip():
                        _log.warning("[%s] ffmpeg stderr: %s", self.name, err[:800])
                    break
                frame = np.frombuffer(raw, dtype=np.uint8).reshape((self.h, self.w, 3))
                with self.lock:
                    self.frame = frame.copy()

            proc.stdout.close()
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

            if self.running:
                time.sleep(2)

    def get_frame(self):
        with self.lock:
            return self.frame.copy() if self.frame is not None else None

    def stop(self):
        self.running = False


def make_placeholder(w, h, label):
    img = np.full((h, w, 3), 18, dtype=np.uint8)
    cv2.putText(img, label,          (w//2 - 90, h//2 - 16), FONT, 0.8, (55, 55, 55), 2)
    cv2.putText(img, "Connecting...", (w//2 - 75, h//2 + 20), FONT, 0.6, (40, 40, 40), 1)
    return img


def overlay_hud(frame, label, fps):
    h, w = frame.shape[:2]
    bar  = frame.copy()
    cv2.rectangle(bar, (0, 0), (w, 34), (0, 0, 0), -1)
    cv2.addWeighted(bar, 0.5, frame, 0.5, 0, frame)
    cv2.putText(frame, label,         (10, 23),    FONT, 0.7, (230, 230, 230), 1, cv2.LINE_AA)
    cv2.putText(frame, f"{fps:.1f} fps", (w-85, 23), FONT, 0.6, (80, 210, 100), 1, cv2.LINE_AA)
    return frame


def main():
    _log.info("CCTV Viewer (H.264) — Q or ESC to quit")

    streams = {name: CameraStream(name, url, TILE_W, TILE_H)
               for name, url in CAMERAS.items()}

    def _shutdown(sig, frame):
        for s in streams.values(): s.stop()
        cv2.destroyAllWindows()
        sys.exit(0)
    signal.signal(signal.SIGINT, _shutdown)

    fps_state  = {n: {"t": time.time(), "n": 0, "fps": 0.0} for n in streams}
    total_w    = TILE_W * len(streams)

    cv2.namedWindow("CCTV", cv2.WINDOW_NORMAL)
    cv2.resizeWindow("CCTV", total_w, TILE_H)

    while True:
        tiles = []
        for name, stream in streams.items():
            frame = stream.get_frame()
            if frame is None:
                tile = make_placeholder(TILE_W, TILE_H, name)
            else:
                fs = fps_state[name]
                fs["n"] += 1
                elapsed = time.time() - fs["t"]
                if elapsed >= 1.0:
                    fs["fps"] = fs["n"] / elapsed
                    fs["n"]   = 0
                    fs["t"]   = time.time()
                tile = overlay_hud(frame, name, fs["fps"])
            tiles.append(tile)

        canvas = np.hstack(tiles)
        ts = time.strftime("%Y-%m-%d  %H:%M:%S")
        cv2.putText(canvas, ts, (total_w - 240, TILE_H - 12),
                    FONT, 0.5, (140, 140, 140), 1, cv2.LINE_AA)

        cv2.imshow("CCTV", canvas)
        if cv2.waitKey(1) & 0xFF in (ord("q"), ord("Q"), 27):
            break

    for s in streams.values():
        s.stop()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
