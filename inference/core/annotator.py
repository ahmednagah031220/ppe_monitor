from collections.abc import Sequence
import cv2
import numpy as np
import tempfile
from pathlib import Path
import subprocess
import math
from core.compliance import ViolationResult


COLOR_OK      = (0, 200, 0)    # green  — compliant
COLOR_VIOLATION = (0, 0, 220)  # red    — violation
COLOR_TEXT    = (255, 255, 255)
FONT          = cv2.FONT_HERSHEY_SIMPLEX


def annotate_frame(
    frame: np.ndarray,
    results: list[ViolationResult],
) -> np.ndarray:
    """
    Draw bounding boxes and PPE status labels on a frame.
    Returns an annotated copy (does not modify the original).
    """
    out = frame.copy()
    all_missing = sorted({ppe for result in results for ppe in result.missing_ppe})

    if all_missing:
        banner = f"Missing PPE: {', '.join(all_missing)}"
        cv2.rectangle(out, (0, 0), (out.shape[1], 36), (0, 0, 180), -1)
        cv2.putText(out, banner, (10, 24), FONT, 0.65, COLOR_TEXT, 2, cv2.LINE_AA)

    for r in results:
        x, y, w, h = [int(v) for v in r.bbox]
        color = COLOR_VIOLATION if r.violation else COLOR_OK

        # Bounding box
        cv2.rectangle(out, (x, y), (x + w, y + h), color, 2)

        # Label background
        label = f"{'VIOLATION' if r.violation else 'OK'} {r.confidence:.0%}"
        (tw, th), _ = cv2.getTextSize(label, FONT, 0.55, 1)
        cv2.rectangle(out, (x, y - th - 6), (x + tw + 4, y), color, -1)
        cv2.putText(out, label, (x + 2, y - 4), FONT, 0.55, COLOR_TEXT, 1, cv2.LINE_AA)

        # Missing PPE list below the box
        if r.missing_ppe:
            missing_str = "Missing: " + ", ".join(r.missing_ppe)
            cv2.putText(out, missing_str, (x, y + h + 16),
                        FONT, 0.5, COLOR_VIOLATION, 1, cv2.LINE_AA)

    return out


def encode_jpeg(frame: np.ndarray, quality: int = 85) -> bytes:
    """Encode a numpy BGR frame to JPEG bytes."""
    success, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not success:
        raise RuntimeError("Failed to encode frame as JPEG")
    return buf.tobytes()


def encode_mp4_clip(
    frame: np.ndarray | Sequence[np.ndarray],
    duration_sec: float = 30.0,
    fps: int = 10,
) -> bytes:
    """
    Encode an MP4 clip from one or many annotated frames.
    If multiple frames are provided, they are written in sequence (dynamic evidence).
    If a single frame is provided, it is lightly animated to avoid a hard-frozen clip.
    """
    bounded_duration = max(1.0, min(float(duration_sec), 60.0))
    frames_dir = Path(tempfile.mkdtemp(prefix="ppe_clip_frames_"))
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as video_tmp:
        video_path = Path(video_tmp.name)

    try:
        frame_count = int(bounded_duration * max(1, fps))
        if isinstance(frame, np.ndarray):
            source_frames = [frame]
        else:
            source_frames = list(frame)
        if not source_frames:
            raise RuntimeError("No frames available for evidence video encoding")
        height, width = source_frames[0].shape[:2]
        single_frame_mode = len(source_frames) == 1

        for i in range(frame_count):
            t = i / max(1, frame_count - 1)
            base = source_frames[i % len(source_frames)]
            animated = base
            if single_frame_mode:
                scale = 1.0 + 0.03 * math.sin(2 * math.pi * t)
                tx = (1.0 - scale) * (width / 2.0)
                ty = (1.0 - scale) * (height / 2.0)
                matrix = np.array([[scale, 0.0, tx], [0.0, scale, ty]], dtype=np.float32)
                animated = cv2.warpAffine(
                    base,
                    matrix,
                    (width, height),
                    flags=cv2.INTER_LINEAR,
                    borderMode=cv2.BORDER_REFLECT,
                )
            else:
                animated = base.copy()
            # Pulse border to indicate this is evidence media.
            pulse = int(40 + 50 * (0.5 + 0.5 * math.sin(2 * math.pi * 2 * t)))
            cv2.rectangle(animated, (3, 3), (width - 4, height - 4), (0, 0, 140 + pulse), 2)
            target = frames_dir / f"frame_{i:04d}.jpg"
            ok = cv2.imwrite(str(target), animated)
            if not ok:
                raise RuntimeError("Failed to encode intermediate frame for video evidence")

        cmd = [
            "ffmpeg",
            "-y",
            "-framerate", str(max(1, fps)),
            "-i", str(frames_dir / "frame_%04d.jpg"),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            str(video_path),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError(f"ffmpeg clip encoding failed: {result.stderr.strip()}")
        return video_path.read_bytes()
    finally:
        if frames_dir.exists():
            for item in frames_dir.glob("*.jpg"):
                item.unlink(missing_ok=True)
            frames_dir.rmdir()
        if video_path.exists():
            video_path.unlink(missing_ok=True)
