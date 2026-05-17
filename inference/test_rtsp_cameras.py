"""Probe RTSP connectivity for both cameras (no YOLO — fast pre-check).

Run from the inference directory (or anywhere with inference/.env):

  python test_rtsp_cameras.py

Uses CAMERA_1_* / CAMERA_2_* from inference/.env when set; otherwise the same
defaults as test_camera.py.
"""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

# Must be set before `import cv2` so FFmpeg picks TCP (avoids SETUP 500 on many DVRs).
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")

import cv2

_PLACEHOLDER_RTSP = "rtsp://127.0.0.1:554/placeholder-replace-in-env"

_DEFAULTS: dict[int, tuple[str, str]] = {
    1: ("Camera 01", _PLACEHOLDER_RTSP),
    2: ("Camera 02", _PLACEHOLDER_RTSP),
}


def _camera(index: int) -> tuple[str, str]:
    name_k, url_k = (
        ("CAMERA_1_NAME", "CAMERA_1_URL")
        if index == 1
        else ("CAMERA_2_NAME", "CAMERA_2_URL")
    )
    dn, du = _DEFAULTS[index]
    return os.getenv(name_k, "").strip() or dn, os.getenv(url_k, "").strip() or du


def probe_rtsp(name: str, url: str, max_reads: int = 45, pause_sec: float = 0.15) -> tuple[bool, str]:
    """Try to open the stream and read at least one non-empty frame."""
    cap = cv2.VideoCapture()
    try:
        if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
            cap.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 10_000)
        if not cap.open(url, cv2.CAP_FFMPEG):
            return False, "open() failed (URL, credentials, TCP route to NVR, or FFmpeg build)"
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    except Exception as exc:
        return False, f"open error: {exc}"

    if not cap.isOpened():
        return False, "VideoCapture did not open (check URL, credentials, and network route)"

    detail = ""
    for _ in range(max_reads):
        ok, frame = cap.read()
        if ok and frame is not None and getattr(frame, "size", 0) > 0:
            h, w = frame.shape[:2]
            detail = f"decoded frame {w}x{h}"
            cap.release()
            return True, detail
        time.sleep(pause_sec)

    cap.release()
    return False, f"opened but no frame after {max_reads} reads (codec / firewall / stream idle?)"


def main() -> int:
    rows: list[tuple[str, str, bool, str]] = []
    all_ok = True
    for idx in (1, 2):
        name, url = _camera(idx)
        ok, msg = probe_rtsp(name, url)
        rows.append((name, url, ok, msg))
        all_ok = all_ok and ok

    print("RTSP probe (OpenCV + FFmpeg backend)\n")
    for name, url, ok, msg in rows:
        status = "OK " if ok else "FAIL"
        print(f"[{status}] {name}")
        print(f"       {msg}")
        # Avoid dumping full credentials in shared logs; show host + path only when possible
        from urllib.parse import urlparse

        try:
            p = urlparse(url)
            redacted = f"{p.scheme}://{p.hostname or ''}:{p.port or ''}{p.path or ''}"
            print(f"       URL: {redacted}")
        except Exception:
            print(f"       URL: (configured)")
        print()

    if not all_ok:
        print("Fix failing streams before running inference or ingestion.", file=sys.stderr)
        return 1
    print("Both cameras responded with at least one frame.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
