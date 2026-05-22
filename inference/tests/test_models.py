from models.compliance import ComplianceResult, ComplianceViolation
from models.detection import Detection, PPE_CLASSES


def test_detection_dataclass_fields():
    det = Detection(
        person_id="p1",
        bbox=[0.0, 0.0, 10.0, 20.0],
        ppe_status={"helmet": True, "vest": False},
        confidence=0.9,
        violation=True,
        missing_ppe=["vest"],
    )
    assert det.person_id == "p1"
    assert det.bbox[2] == 10.0
    assert "helmet" in PPE_CLASSES


def test_compliance_result_defaults():
    result = ComplianceResult(camera_id="cam-1", compliant=True)
    assert result.violations == []
    assert result.person_count == 0


def test_compliance_violation_optional_fingerprint():
    v = ComplianceViolation(violation_type="helmet", confidence=0.8)
    assert v.identity_fingerprint is None
