"""Pure-function tests for PPE label normalization.

Importing the worker module triggers transitive imports of frame_queue and
settings; safe because nothing connects to Redis until connect() is called.
"""

from __future__ import annotations

import pytest


@pytest.fixture
def normalize():
    from workers.inference_worker import normalize_ppe_label

    return normalize_ppe_label


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("no_helmet", "helmet"),
        ("NO_VEST", "vest"),
        ("  no_gloves  ", "gloves"),
        ("no_safety_boots", "boots"),
        ("helmet", "helmet"),
        ("VEST", "vest"),
    ],
)
def test_normalize_known_labels(normalize, raw, expected):
    assert normalize(raw) == expected


@pytest.mark.parametrize("raw", ["unknown", "", "person", "no_jacket", "garbage_label"])
def test_normalize_unknown_returns_none(normalize, raw):
    assert normalize(raw) is None


def test_all_allowed_round_trip(normalize):
    from workers.inference_worker import ALLOWED_PPE

    for label in ALLOWED_PPE:
        assert normalize(label) == label
