import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import numpy as np
import pytest
from models.base import Detection
from core.compliance import check_compliance
from core.annotator import annotate_frame, encode_jpeg


# ── Fixtures ──────────────────────────────────────────────────────────────────
def make_detection(missing: list[str]) -> Detection:
    all_ppe = ["helmet", "vest", "gloves", "goggles", "boots"]
    return Detection(
        person_id="track_test",
        bbox=[10.0, 10.0, 100.0, 200.0],
        ppe_status={p: p not in missing for p in all_ppe},
        confidence=0.9,
        violation=len(missing) > 0,
        missing_ppe=missing,
    )


# ── Compliance engine ─────────────────────────────────────────────────────────
def test_no_violation_when_all_ppe_present():
    det = make_detection(missing=[])
    results = check_compliance([det], required_ppe=["helmet", "vest"])
    assert results[0].violation is False
    assert results[0].missing_ppe == []


def test_violation_only_for_required_ppe():
    # Missing gloves — but zone doesn't require gloves
    det = make_detection(missing=["gloves"])
    results = check_compliance([det], required_ppe=["helmet", "vest"])
    assert results[0].violation is False
    assert results[0].missing_ppe == []


def test_violation_when_required_ppe_missing():
    det = make_detection(missing=["helmet", "gloves"])
    results = check_compliance([det], required_ppe=["helmet", "vest"])
    assert results[0].violation is True
    assert results[0].missing_ppe == ["helmet"]   # gloves not required


def test_multiple_persons():
    dets = [
        make_detection(missing=[]),           # compliant
        make_detection(missing=["vest"]),     # violation
    ]
    results = check_compliance(dets, required_ppe=["helmet", "vest"])
    assert results[0].violation is False
    assert results[1].violation is True


# ── Annotator ─────────────────────────────────────────────────────────────────
def test_annotate_frame_returns_same_shape():
    from core.compliance import ViolationResult
    frame = np.zeros((480, 640, 3), dtype=np.uint8)
    result = ViolationResult(
        person_id="track_1",
        bbox=[50.0, 50.0, 100.0, 200.0],
        ppe_status={"helmet": False, "vest": True, "gloves": True, "goggles": True, "boots": True},
        violation=True,
        missing_ppe=["helmet"],
        confidence=0.88,
    )
    annotated = annotate_frame(frame, [result])
    assert annotated.shape == frame.shape


def test_encode_jpeg_produces_bytes():
    frame = np.zeros((100, 100, 3), dtype=np.uint8)
    data = encode_jpeg(frame)
    assert isinstance(data, bytes)
    assert len(data) > 0
    assert data[:2] == b"\xff\xd8"   # JPEG magic bytes
