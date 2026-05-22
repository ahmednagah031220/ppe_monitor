from __future__ import annotations

import os

os.environ.setdefault("DETECTION_CONFIDENCE", "0.35")

from detectors.ultralytics_detector import UltralyticsDetector

FRAME_SHAPE = (1080, 1920, 3)


def _full_body_box() -> list[float]:
    return [800.0, 60.0, 1100.0, 1020.0]


def _upper_body_box() -> list[float]:
    return [800.0, 40.0, 1100.0, 540.0]


def _heavy_top_crop_box() -> list[float]:
    return [800.0, -1500.0, 1100.0, 1080.0]


def test_full_body_all_regions_visible():
    visible = UltralyticsDetector._visible_body_regions(_full_body_box(), FRAME_SHAPE)
    assert visible == {
        "helmet": True,
        "goggles": True,
        "vest": True,
        "gloves": True,
        "boots": True,
    }


def test_upper_body_boots_not_visible():
    visible = UltralyticsDetector._visible_body_regions(_upper_body_box(), FRAME_SHAPE)
    assert visible["boots"] is False


def test_heavy_top_crop_only_boots_region():
    visible = UltralyticsDetector._visible_body_regions(_heavy_top_crop_box(), FRAME_SHAPE)
    assert visible["boots"] is True
    assert visible["helmet"] is False


def test_effective_confidence_clamping():
    assert UltralyticsDetector._effective_confidence(0.35, None) == 0.35
    assert UltralyticsDetector._effective_confidence(0.35, 0.9) == 0.9
    assert UltralyticsDetector._effective_confidence(0.35, 0.0) == 0.05
    assert UltralyticsDetector._effective_confidence(0.35, 2.0) == 1.0
