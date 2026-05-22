from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pytest

from detectors.base import Detection, PPEDetector
from detectors.manager import ModelRegistry


@dataclass
class FakeDetector(PPEDetector):
    name: str

    def detect(
        self, frame: np.ndarray, confidence_threshold: float | None = None
    ) -> list[Detection]:
        _ = frame, confidence_threshold
        return []

    def warmup(self) -> None:
        return


@pytest.mark.asyncio
async def test_load_activate_and_rollback(monkeypatch: pytest.MonkeyPatch):
    async def _noop_validate(self, _detector):
        return

    monkeypatch.setattr("detectors.manager.build_detector", lambda model_class, checkpoint: FakeDetector(f"{model_class}:{checkpoint}"))
    monkeypatch.setattr(ModelRegistry, "_validate_detector", _noop_validate)

    registry = ModelRegistry()
    await registry.load_model("v1", "heuristic", activate=True)
    await registry.load_model("v2", "heuristic", activate=False)
    state = await registry.health()
    assert state["active_version"] == "v1"

    await registry.activate("v2")
    state = await registry.health()
    assert state["active_version"] == "v2"

    await registry.rollback()
    state = await registry.health()
    assert state["active_version"] == "v1"


@pytest.mark.asyncio
async def test_acquire_keeps_inflight_refs(monkeypatch: pytest.MonkeyPatch):
    async def _noop_validate(self, _detector):
        return

    monkeypatch.setattr("detectors.manager.build_detector", lambda model_class, checkpoint: FakeDetector(f"{model_class}:{checkpoint}"))
    monkeypatch.setattr(ModelRegistry, "_validate_detector", _noop_validate)

    registry = ModelRegistry()
    await registry.load_model("v1", "heuristic", activate=True)
    lease = await registry.acquire()
    models = await registry.list_models()
    assert next(m for m in models if m["version"] == "v1")["active_refs"] == 1
    await lease.release()
    models = await registry.list_models()
    assert next(m for m in models if m["version"] == "v1")["active_refs"] == 0
