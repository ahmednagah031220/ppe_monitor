from __future__ import annotations

import asyncio
import gc
import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

import numpy as np

from core.logger import get_logger
from detectors.base import PPEDetector
from detectors.factory import build_detector, load_detector

logger = get_logger("inference")


@dataclass
class ModelEntry:
    version: str
    model_class: str
    checkpoint: str | None
    detector: PPEDetector
    loaded_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    active_refs: int = 0
    active: bool = False
    health: str = "ready"
    last_error: str | None = None


class ModelLease:
    """Reference-counted model lease for request-safe hot swapping."""

    def __init__(self, manager: "ModelRegistry", entry: ModelEntry):
        self._manager = manager
        self.entry = entry
        self.detector = entry.detector
        self.version = entry.version
        self._released = False

    async def release(self) -> None:
        if self._released:
            return
        self._released = True
        await self._manager.release(self.version)

    async def __aenter__(self) -> "ModelLease":
        return self

    async def __aexit__(self, _exc_type: Any, _exc: Any, _tb: Any) -> None:
        await self.release()


class ModelRegistry:
    def __init__(self):
        self._models: dict[str, ModelEntry] = {}
        self._active_version: str | None = None
        self._previous_versions: list[str] = []
        self._lock = asyncio.Lock()

    async def bootstrap_default(self, version: str = "default") -> None:
        async with self._lock:
            if self._active_version is not None:
                return
            detector = await asyncio.to_thread(load_detector)
            model_class = os.getenv("MODEL_CLASS", "").strip().lower() or "ultralytics"
            entry = ModelEntry(
                version=version,
                model_class=model_class,
                checkpoint=getattr(detector, "checkpoint", None),
                detector=detector,
                active=True,
            )
            self._models[version] = entry
            self._active_version = version
            logger.info("Default model bootstrapped: version=%s", version)

    async def load_model(
        self,
        version: str,
        model_class: str,
        checkpoint: str | None = None,
        activate: bool = False,
    ) -> ModelEntry:
        async with self._lock:
            if version in self._models:
                raise ValueError(f"Model version already loaded: {version}")

        logger.info(
            "Loading model version=%s class=%s checkpoint=%s",
            version,
            model_class,
            checkpoint or "<env/default>",
        )
        detector = await asyncio.to_thread(build_detector, model_class, checkpoint)
        await self._validate_detector(detector)
        entry = ModelEntry(
            version=version,
            model_class=model_class,
            checkpoint=checkpoint,
            detector=detector,
        )

        async with self._lock:
            self._models[version] = entry
            if activate:
                self._activate_locked(version)
            logger.info("Model loaded: version=%s active=%s", version, entry.active)
            return entry

    async def activate(self, version: str) -> ModelEntry:
        async with self._lock:
            if version not in self._models:
                raise KeyError(f"Unknown model version: {version}")
            self._activate_locked(version)
            entry = self._models[version]
        logger.info("Activated model version=%s", version)
        return entry

    async def rollback(self) -> ModelEntry:
        async with self._lock:
            while self._previous_versions:
                candidate = self._previous_versions.pop()
                if candidate in self._models:
                    self._activate_locked(candidate)
                    logger.info("Rolled back active model to version=%s", candidate)
                    return self._models[candidate]
            raise RuntimeError("No previous model version available for rollback")

    async def acquire(self, requested_version: str | None = None) -> ModelLease:
        async with self._lock:
            if requested_version is not None and requested_version not in self._models:
                raise KeyError(f"Unknown model version: {requested_version}")
            version = requested_version or self._active_version
            if version is None or version not in self._models:
                raise RuntimeError("No active model available")
            entry = self._models[version]
            entry.active_refs += 1
        return ModelLease(self, entry)

    async def release(self, version: str) -> None:
        async with self._lock:
            entry = self._models.get(version)
            if entry is None:
                return
            entry.active_refs = max(0, entry.active_refs - 1)

    async def unload(self, version: str, force: bool = False) -> None:
        async with self._lock:
            if version not in self._models:
                raise KeyError(f"Unknown model version: {version}")
            if self._active_version == version:
                raise ValueError("Cannot unload active model version")
            entry = self._models[version]
            if entry.active_refs > 0 and not force:
                raise RuntimeError(
                    f"Model {version} still has in-flight requests: {entry.active_refs}"
                )
            del self._models[version]

        self._release_detector_resources(entry.detector)
        logger.info("Unloaded model version=%s", version)

    async def list_models(self) -> list[dict[str, Any]]:
        async with self._lock:
            active = self._active_version
            out = []
            for entry in self._models.values():
                out.append(
                    {
                        "version": entry.version,
                        "model_class": entry.model_class,
                        "checkpoint": entry.checkpoint,
                        "active": entry.version == active,
                        "active_refs": entry.active_refs,
                        "loaded_at": entry.loaded_at.isoformat(),
                        "health": entry.health,
                        "last_error": entry.last_error,
                    }
                )
            out.sort(key=lambda item: item["loaded_at"])
            return out

    async def health(self, version: str | None = None) -> dict[str, Any]:
        async with self._lock:
            if version is None:
                active_entry = (
                    self._models[self._active_version]
                    if self._active_version and self._active_version in self._models
                    else None
                )
                return {
                    "status": "ok" if active_entry else "degraded",
                    "active_version": self._active_version,
                    "loaded_versions": sorted(self._models.keys()),
                }
            entry = self._models.get(version)
            if not entry:
                raise KeyError(f"Unknown model version: {version}")
            return {
                "version": entry.version,
                "status": entry.health,
                "active": self._active_version == entry.version,
                "active_refs": entry.active_refs,
                "loaded_at": entry.loaded_at.isoformat(),
                "last_error": entry.last_error,
            }

    async def shutdown(self) -> None:
        async with self._lock:
            models = list(self._models.values())
            self._models.clear()
            self._active_version = None
            self._previous_versions.clear()
        for entry in models:
            self._release_detector_resources(entry.detector)
        logger.info("Model registry shutdown complete")

    async def _validate_detector(self, detector: PPEDetector) -> None:
        # Sanity check: one sample inference after warmup.
        sample = np.zeros((320, 320, 3), dtype=np.uint8)
        _ = await asyncio.to_thread(detector.detect, sample, None)

    def _activate_locked(self, version: str) -> None:
        if version not in self._models:
            raise KeyError(f"Unknown model version: {version}")
        current = self._active_version
        if current == version:
            return
        if current is not None:
            self._models[current].active = False
            self._previous_versions.append(current)
        self._models[version].active = True
        self._active_version = version

    def _release_detector_resources(self, detector: PPEDetector) -> None:
        # Best effort resource cleanup for CPU/GPU memory.
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass
        del detector
        gc.collect()
