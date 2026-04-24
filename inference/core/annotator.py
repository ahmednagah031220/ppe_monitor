import cv2
import numpy as np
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
