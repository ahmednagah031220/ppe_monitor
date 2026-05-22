from __future__ import annotations

import numpy as np
import pytest

from detectors.base import Detection, PPEDetector
from detectors.factory import build_detector, register, registered, unregister


class StubDetector(PPEDetector):
    def warmup(self) -> None:
        pass

    def detect(self, frame: np.ndarray, confidence_threshold: float | None = None) -> list[Detection]:
        return []


def test_register_custom_detector_builds():
    name = "_stub_registry_test_detector"
    unregister(name)
    register(name, lambda _ck: StubDetector())
    d = build_detector(name, None)
    assert isinstance(d, StubDetector)
    assert name in registered()
    unregister(name)


def test_unknown_model_class_message():
    with pytest.raises(ValueError) as exc:
        build_detector("___not_a_registered_model_class___", None)
    assert "Registered:" in str(exc.value)
