"""Ultralytics YOLO-family detector (YOLOv5/v8/v11, RT-DETR weights via ultralytics)."""

import os
import uuid
from pathlib import Path

import numpy as np

try:
    from ultralytics import YOLO
except Exception as import_error:
    YOLO = None
    YOLO_IMPORT_ERROR = import_error
else:
    YOLO_IMPORT_ERROR = None

from core.env_util import require_env
from core.logger import get_logger

from .base import PPEDetector, Detection, PPE_CLASSES

_log = get_logger("inference.ultralytics")


def resolve_model_checkpoint(explicit: str | None) -> str:
    """Prefer explicit arg, then ``MODEL_CHECKPOINT``, then ``inference/model.pt``."""
    if explicit is not None and str(explicit).strip():
        return str(explicit).strip()
    env = os.getenv("MODEL_CHECKPOINT", "").strip()
    if env:
        return env
    inference_root = Path(__file__).resolve().parents[1]
    bundled = inference_root / "model.pt"
    if bundled.is_file():
        return str(bundled)
    raise RuntimeError(
        "MODEL_CHECKPOINT is not set and inference/model.pt was not found. "
        "Set MODEL_CHECKPOINT to your weights path.",
    )


PERSON_CLASS_ID = 5
try:
    CONFIDENCE_THRESHOLD = float(require_env("DETECTION_CONFIDENCE"))
except ValueError as exc:
    raise RuntimeError("DETECTION_CONFIDENCE must be a number") from exc
if not (0.0 < CONFIDENCE_THRESHOLD <= 1.0):
    raise RuntimeError("DETECTION_CONFIDENCE must be greater than 0 and at most 1")
GENERIC_MODEL_ASSUME_PPE_MISSING = os.getenv("GENERIC_MODEL_ASSUME_PPE_MISSING", "true").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}


class UltralyticsDetector(PPEDetector):
    """
    Loads any Ultralytics-compatible checkpoint (`.pt` or hub id).

    Custom PPE-YOLOv11s (AFPN / CA) weights require :mod:`ppe_custom` to be imported
    before construction; this class imports it automatically so ``parse_model``
    matches the trained architecture.
    """

    def __init__(self, checkpoint: str | None = None):
        if YOLO is None:
            raise RuntimeError(f"ultralytics is unavailable: {YOLO_IMPORT_ERROR}")
        import ppe_custom  # noqa: F401 — register custom blocks + parse_model before load

        self.checkpoint = resolve_model_checkpoint(checkpoint)
        self.model = YOLO(self.checkpoint)
        self.conf = CONFIDENCE_THRESHOLD
        self.class_names: dict[int, str] = self._normalize_names(getattr(self.model, "names", {}))
        self.person_class_id = self._find_class_id("person", default=PERSON_CLASS_ID)
        self.ppe_class_ids: dict[str, int] = {}
        for ppe in PPE_CLASSES:
            class_id = self._find_class_id(ppe, default=None)
            if class_id is not None:
                self.ppe_class_ids[ppe] = class_id
        # e.g. no_helmet → treat as helmet absent when the box overlaps the person
        self._negative_class_to_key: dict[int, str] = {}
        for neg_label, pos_key in (("no_helmet", "helmet"), ("no_vest", "vest")):
            if pos_key not in PPE_CLASSES:
                continue
            neg_id = self._find_class_id(neg_label, default=None)
            if neg_id is not None:
                self._negative_class_to_key[neg_id] = pos_key
        self.person_only_mode = len(self.ppe_class_ids) == 0
        if self.person_only_mode:
            _log.warning(
                "generic detector mode: no PPE classes in checkpoint; person-only policy "
                "(assume missing PPE=%s)",
                GENERIC_MODEL_ASSUME_PPE_MISSING,
            )

    @staticmethod
    def _normalize_names(names: dict | list | tuple) -> dict[int, str]:
        if isinstance(names, dict):
            return {int(k): str(v).strip().lower() for k, v in names.items()}
        if isinstance(names, (list, tuple)):
            return {i: str(v).strip().lower() for i, v in enumerate(names)}
        return {}

    def _find_class_id(self, label: str, default: int | None) -> int | None:
        target = label.strip().lower()
        for class_id, name in self.class_names.items():
            if name == target:
                return class_id
        return default

    def warmup(self) -> None:
        dummy = np.zeros((640, 640, 3), dtype=np.uint8)
        self.model(dummy, verbose=False)

    @staticmethod
    def _effective_confidence(base: float, override: float | None) -> float:
        if override is None:
            return base
        return max(0.05, min(1.0, float(override)))

    @staticmethod
    def _region_visible(
        y1: float,
        person_h: float,
        frame_h: float,
        start_ratio: float,
        end_ratio: float,
        min_visible_fraction: float,
    ) -> bool:
        region_top = y1 + person_h * start_ratio
        region_bot = y1 + person_h * end_ratio
        visible_top = max(region_top, 0.0)
        visible_bot = min(region_bot, float(frame_h))
        visible_height = max(0.0, visible_bot - visible_top)
        region_height = max(1e-6, person_h * (end_ratio - start_ratio))
        return (visible_height / region_height) >= min_visible_fraction

    @staticmethod
    def _visible_body_regions(
        person_xyxy: list[float],
        frame_shape: tuple[int, int, int],
    ) -> dict[str, bool]:
        frame_h, frame_w = float(frame_shape[0]), float(frame_shape[1])
        _x1, y1, x2, y2 = person_xyxy
        person_h = max(1.0, y2 - y1)
        person_w = max(1.0, x2 - _x1)

        head_visible = (
            UltralyticsDetector._region_visible(y1, person_h, frame_h, 0.0, 0.22, 0.7)
            and y1 >= 0.0
        )
        torso_visible = UltralyticsDetector._region_visible(
            y1, person_h, frame_h, 0.30, 0.65, 0.7
        )
        hands_region_visible = UltralyticsDetector._region_visible(
            y1, person_h, frame_h, 0.35, 0.70, 0.7
        )
        hands_visible = hands_region_visible and (person_w / max(1.0, frame_w)) >= 0.05
        feet_region_visible = UltralyticsDetector._region_visible(
            y1, person_h, frame_h, 0.72, 1.00, 0.35
        )
        feet_visible = feet_region_visible and y2 >= (frame_h * 0.85)

        return {
            "helmet": head_visible,
            "goggles": head_visible,
            "vest": torso_visible,
            "gloves": hands_visible,
            "boots": feet_visible,
        }

    def detect(self, frame: np.ndarray, confidence_threshold: float | None = None) -> list[Detection]:
        conf = self._effective_confidence(self.conf, confidence_threshold)
        results = self.model.track(
            frame,
            conf=conf,
            persist=True,
            tracker="bytetrack.yaml",
            verbose=False,
        )
        detections: list[Detection] = []

        for result in results:
            boxes = result.boxes
            if boxes is None or len(boxes) == 0:
                continue

            person_boxes = []
            ppe_boxes: list[tuple[list[float], str]] = []
            neg_boxes: list[tuple[list[float], str]] = []

            for box in boxes:
                cls_id = int(box.cls[0])
                conf_b = float(box.conf[0])
                xyxy = box.xyxy[0].tolist()
                xywh = box.xywh[0].tolist()
                track_id_raw = getattr(box, "id", None)
                if track_id_raw is not None:
                    try:
                        track_id = f"trk_{int(track_id_raw[0])}"
                    except (TypeError, IndexError, ValueError):
                        track_id = None
                else:
                    track_id = None

                if cls_id == self.person_class_id:
                    person_boxes.append({
                        "bbox": xywh,
                        "xyxy": xyxy,
                        "conf": conf_b,
                        "track_id": track_id,
                    })
                elif cls_id in self._negative_class_to_key:
                    neg_boxes.append((xyxy, self._negative_class_to_key[cls_id]))
                elif not self.person_only_mode:
                    for ppe_label, ppe_class_id in self.ppe_class_ids.items():
                        if cls_id == ppe_class_id:
                            ppe_boxes.append((xyxy, ppe_label))
                            break

            for person in person_boxes:
                visibility = self._visible_body_regions(person["xyxy"], frame.shape)
                if self.person_only_mode:
                    ppe_status = {}
                    for cls in PPE_CLASSES:
                        if not visibility.get(cls, True):
                            ppe_status[cls] = True
                        else:
                            ppe_status[cls] = False if GENERIC_MODEL_ASSUME_PPE_MISSING else True
                else:
                    ppe_status = {cls: False for cls in PPE_CLASSES}
                px1, py1, px2, py2 = person["xyxy"]

                if not self.person_only_mode:
                    for ppe_xyxy, ppe_class in ppe_boxes:
                        if self._overlaps(ppe_xyxy, [px1, py1, px2, py2]):
                            ppe_status[ppe_class] = True
                    for neg_xyxy, neg_key in neg_boxes:
                        if self._overlaps(neg_xyxy, [px1, py1, px2, py2]):
                            ppe_status[neg_key] = False

                missing = [
                    cls
                    for cls, present in ppe_status.items()
                    if not present and visibility.get(cls, True)
                ]
                cx, cy, w, h = person["bbox"]

                person_id = person["track_id"] or f"trk_unassigned_{uuid.uuid4().hex[:8]}"

                detections.append(Detection(
                    person_id=person_id,
                    bbox=[cx - w / 2, cy - h / 2, w, h],
                    ppe_status=ppe_status,
                    confidence=round(person["conf"], 3),
                    violation=len(missing) > 0,
                    missing_ppe=missing,
                ))

        return detections

    @staticmethod
    def _overlaps(box_a: list[float], box_b: list[float], threshold: float = 0.1) -> bool:
        ax1, ay1, ax2, ay2 = box_a
        bx1, by1, bx2, by2 = box_b

        ix1 = max(ax1, bx1)
        iy1 = max(ay1, by1)
        ix2 = min(ax2, bx2)
        iy2 = min(ay2, by2)

        if ix2 <= ix1 or iy2 <= iy1:
            return False

        inter_area = (ix2 - ix1) * (iy2 - iy1)
        a_area = max((ax2 - ax1) * (ay2 - ay1), 1)
        return (inter_area / a_area) >= threshold


# Backwards compatibility for imports still using the old class name
YOLOv8Detector = UltralyticsDetector
