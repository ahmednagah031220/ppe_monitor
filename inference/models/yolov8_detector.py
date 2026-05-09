"""Compatibility shim — import :mod:`ultralytics_detector` instead."""

from .ultralytics_detector import UltralyticsDetector, YOLOv8Detector

__all__ = ["UltralyticsDetector", "YOLOv8Detector"]
