import uuid

import numpy as np

from .base import Detection, PPEDetector


class HeuristicDetector(PPEDetector):
    """
    Lightweight detector fallback used when YOLO dependencies are unavailable.
    Produces one person box and marks missing helmet/vest based on frame brightness.
    """

    def warmup(self) -> None:
        return

    def detect(self, frame: np.ndarray, confidence_threshold: float | None = None) -> list[Detection]:
        height, width = frame.shape[:2]
        gray = frame.mean(axis=2)
        top_region = gray[: max(1, height // 3), :]
        torso_region = gray[max(1, height // 3): max(2, (2 * height) // 3), :]

        helmet_present = float(top_region.mean()) > 85.0
        vest_present = float(torso_region.mean()) > 75.0
        gloves_present = True
        goggles_present = True
        boots_present = True

        ppe_status = {
            "helmet": helmet_present,
            "vest": vest_present,
            "gloves": gloves_present,
            "goggles": goggles_present,
            "boots": boots_present,
        }
        missing = [label for label, present in ppe_status.items() if not present]

        return [
            Detection(
                person_id=f"heuristic_{uuid.uuid4().hex[:8]}",
                bbox=[0.0, 0.0, float(width), float(height)],
                ppe_status=ppe_status,
                confidence=0.6,
                violation=len(missing) > 0,
                missing_ppe=missing,
            )
        ]
