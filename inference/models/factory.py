from __future__ import annotations

import os
from typing import Callable

from core.logger import get_logger

from .base import PPEDetector

_log = get_logger("inference.factory")

DetectorBuilder = Callable[[str | None], PPEDetector]

_registry: dict[str, DetectorBuilder] = {}


def register(name: str, builder: DetectorBuilder) -> None:
    """Register a detector builder. Last registration wins for the same name."""
    key = name.strip().lower()
    _registry[key] = builder


def unregister(name: str) -> None:
    _registry.pop(name.strip().lower(), None)


def registered() -> list[str]:
    return sorted(_registry.keys())


def require_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def build_detector(model_class: str, checkpoint: str | None = None) -> PPEDetector:
    key = model_class.strip().lower()
    if key not in _registry:
        raise ValueError(
            f"Unknown MODEL_CLASS '{model_class}'. Registered: {registered()}",
        )
    detector = _registry[key](checkpoint)
    detector.warmup()
    return detector


def load_detector() -> PPEDetector:
    model_class = require_env("MODEL_CLASS").lower()
    checkpoint = os.getenv("MODEL_CHECKPOINT", "").strip() or None
    return build_detector(model_class, checkpoint)


def _register_builtin_detectors() -> None:
    """Idempotent: safe to call multiple times."""

    def build_ultralytics(checkpoint: str | None) -> PPEDetector:
        from .ultralytics_detector import UltralyticsDetector

        try:
            return UltralyticsDetector(checkpoint=checkpoint)
        except Exception as error:
            from .heuristic_detector import HeuristicDetector

            _log.warning(
                "Ultralytics detector unavailable (%s); falling back to heuristic",
                error,
            )
            return HeuristicDetector()

    def build_heuristic(_checkpoint: str | None) -> PPEDetector:
        from .heuristic_detector import HeuristicDetector

        return HeuristicDetector()

    for alias in (
        "ultralytics",
        "yolo",
        "yolov5",
        "yolov8",
        "yolov11",
        "yolo11",
        "rtdetr",
    ):
        register(alias, build_ultralytics)
    register("heuristic", build_heuristic)


def _register_entry_point_plugins() -> None:
    try:
        from importlib.metadata import entry_points
    except ImportError:
        return
    try:
        eps = entry_points(group="ppe_monitor.detectors")
    except TypeError:
        # Python 3.9: no group= kwarg; skip external plugins
        return
    for ep in eps:
        try:
            builder = ep.load()
            if callable(builder):
                register(ep.name, builder)
        except Exception as e:
            _log.warning("failed to load detector plugin %s: %s", ep.name, e)


_register_builtin_detectors()
_register_entry_point_plugins()
