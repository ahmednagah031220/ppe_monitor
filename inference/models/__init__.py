"""Pluggable PPE detectors — register custom builders via :func:`register`."""

from .base import PPEDetector, Detection, PPE_CLASSES
from .composite_detector import CompositeDetector
from .factory import (
    build_detector,
    load_detector,
    register,
    registered,
    unregister,
)

__all__ = [
    "PPEDetector",
    "Detection",
    "PPE_CLASSES",
    "CompositeDetector",
    "register",
    "unregister",
    "registered",
    "build_detector",
    "load_detector",
]
