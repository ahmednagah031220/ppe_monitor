import os
import uuid
import numpy as np
from ultralytics import YOLO

from .base import PPEDetector, Detection, PPE_CLASSES

def require_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


# Map model class indices → PPE class keys
# Adjust this mapping to match your checkpoint's class order
YOLO_CLASS_MAP: dict[int, str] = {
    0: "helmet",
    1: "vest",
    2: "gloves",
    3: "goggles",
    4: "boots",
    # person class — used to anchor detections
    5: "person",
}

PERSON_CLASS_ID = 5
CONFIDENCE_THRESHOLD = float(require_env("DETECTION_CONFIDENCE"))


class YOLOv8Detector(PPEDetector):
    """
    YOLOv8-based PPE detector.

    Expects a checkpoint trained on 5 PPE classes + person.
    Default checkpoint: yolov8n_ppe.pt (nano for CPU dev, swap to yolov8s/m for prod GPU).

    Download a pre-trained PPE checkpoint from Roboflow Universe:
      https://universe.roboflow.com/  (search: "PPE Detection")
    Or set MODEL_CHECKPOINT env var to your own .pt path.
    """

    def __init__(self, checkpoint: str | None = None):
        self.checkpoint = checkpoint or require_env("MODEL_CHECKPOINT")
        self.model = YOLO(self.checkpoint)
        self.conf = CONFIDENCE_THRESHOLD

    def warmup(self) -> None:
        dummy = np.zeros((640, 640, 3), dtype=np.uint8)
        self.model(dummy, verbose=False)

    def detect(self, frame: np.ndarray) -> list[Detection]:
        results = self.model(frame, conf=self.conf, verbose=False)
        detections: list[Detection] = []

        for result in results:
            boxes = result.boxes
            if boxes is None or len(boxes) == 0:
                continue

            # Separate person boxes from PPE boxes
            person_boxes = []
            ppe_boxes: list[tuple[list[float], str]] = []

            for box in boxes:
                cls_id  = int(box.cls[0])
                conf    = float(box.conf[0])
                xyxy    = box.xyxy[0].tolist()   # [x1, y1, x2, y2]
                xywh    = box.xywh[0].tolist()   # [cx, cy, w, h]

                if cls_id == PERSON_CLASS_ID:
                    person_boxes.append({"bbox": xywh, "xyxy": xyxy, "conf": conf})
                elif cls_id in YOLO_CLASS_MAP:
                    ppe_boxes.append((xyxy, YOLO_CLASS_MAP[cls_id]))

            # Associate PPE boxes with the nearest person via IoU / containment
            for person in person_boxes:
                ppe_status = {cls: False for cls in PPE_CLASSES}
                px1, py1, px2, py2 = person["xyxy"]

                for ppe_xyxy, ppe_class in ppe_boxes:
                    if self._overlaps(ppe_xyxy, [px1, py1, px2, py2]):
                        ppe_status[ppe_class] = True

                missing = [cls for cls, present in ppe_status.items() if not present]
                cx, cy, w, h = person["bbox"]

                detections.append(Detection(
                    person_id=f"track_{uuid.uuid4().hex[:8]}",
                    bbox=[cx - w / 2, cy - h / 2, w, h],   # convert to [x, y, w, h]
                    ppe_status=ppe_status,
                    confidence=round(person["conf"], 3),
                    violation=len(missing) > 0,
                    missing_ppe=missing,
                ))

        return detections

    @staticmethod
    def _overlaps(box_a: list[float], box_b: list[float], threshold: float = 0.1) -> bool:
        """Check if box_a overlaps box_b by at least `threshold` of box_a's area."""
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
