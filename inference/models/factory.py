import os
from .base import PPEDetector


def load_detector() -> PPEDetector:
    """
    Factory: instantiate the detector configured by MODEL_CLASS env var.

    Supported values:
      - "yolov8"  (default) → YOLOv8Detector
      - Add more here as you extend the system

    Usage:
        detector = load_detector()
        detections = detector.detect(frame)
    """
    model_class = os.getenv("MODEL_CLASS", "yolov8").lower()

    if model_class == "yolov8":
        from .yolov8_detector import YOLOv8Detector
        detector = YOLOv8Detector()
    else:
        raise ValueError(f"Unknown MODEL_CLASS: '{model_class}'. Supported: yolov8")

    detector.warmup()
    return detector
