"""64-bit appearance fingerprint for violation deduplication (per person crop)."""

from __future__ import annotations

import cv2
import numpy as np

# Standard dHash: 9×8 grayscale → 8×8 horizontal comparisons = 64 bits.
_DHASH_W = 9
_DHASH_H = 8


def _gray_crop(bgr: np.ndarray, bbox_xywh: list[float]) -> np.ndarray | None:
    """Crop BGR using ``bbox_xywh`` as center ``[x, y, w, h]``; return uint8 gray."""
    if bgr.size == 0 or len(bbox_xywh) != 4:
        return None
    cx, cy, w, h = (float(v) for v in bbox_xywh)
    h_img, w_img = bgr.shape[:2]
    if w <= 1 or h <= 1:
        return None
    x1 = int(max(0.0, cx - w / 2.0))
    y1 = int(max(0.0, cy - h / 2.0))
    x2 = int(min(float(w_img), cx + w / 2.0))
    y2 = int(min(float(h_img), cy + h / 2.0))
    if x2 <= x1 or y2 <= y1:
        return None
    crop = bgr[y1:y2, x1:x2]
    if crop.size == 0:
        return None
    gray = np.mean(crop, axis=2).astype(np.uint8)
    return gray


def _bbox_anchor_byte(bbox_xywh: list[float], frame_shape: tuple[int, ...]) -> int:
    """One byte of coarse position/size to separate nearby people."""
    if len(frame_shape) < 2:
        return 0
    fh, fw = float(frame_shape[0]), float(frame_shape[1])
    cx, cy, w, h = (float(v) for v in bbox_xywh)
    qx = int(min(15, max(0, (cx / max(1.0, fw)) * 16.0)))
    qy = int(min(15, max(0, (cy / max(1.0, fh)) * 16.0)))
    return ((qx & 0x0F) << 4) | (qy & 0x0F)


def compute_person_fingerprint_uint64(bgr: np.ndarray, bbox_xywh: list[float]) -> int:
    """Return a 64-bit value: 56-bit dHash + 8-bit coarse bbox anchor."""
    gray = _gray_crop(bgr, bbox_xywh)
    anchor = _bbox_anchor_byte(bbox_xywh, bgr.shape)
    if gray is None or gray.shape[0] < 2 or gray.shape[1] < 2:
        return int(anchor) & 0xFF

    resized = cv2.resize(gray, (_DHASH_W, _DHASH_H), interpolation=cv2.INTER_AREA)
    bits56 = 0
    idx = 0
    for y in range(8):
        for x in range(8):
            if int(resized[y, x]) > int(resized[y, x + 1]):
                bits56 |= 1 << idx
            idx += 1
    # 56 bits used; pack anchor into top bits would break dHash compare.
    # XOR anchor into low byte of dHash so hamming stays local.
    mixed = (bits56 << 8) | anchor
    return int(mixed) & 0xFFFFFFFFFFFFFFFF


def fingerprint_uint64_to_hex(value: int) -> str:
    return f"{value & 0xFFFFFFFFFFFFFFFF:016x}"


def hamming_uint64(a: int, b: int) -> int:
    return int((a ^ b).bit_count())
