from dataclasses import dataclass
from detectors.base import Detection


@dataclass
class ViolationResult:
    person_id: str
    bbox: list[float]
    ppe_status: dict[str, bool]
    violation: bool
    missing_ppe: list[str]   # only items in zone's required_ppe
    confidence: float


def check_compliance(
    detections: list[Detection],
    required_ppe: list[str],
) -> list[ViolationResult]:
    """
    Filter detections against a zone's required_ppe list.

    Raw ``missing_ppe`` on each detection lists absent items the model can
    evaluate for that person (canonical keys such as ``helmet``, ``vest``).
    A zone violation is only raised when a missing item is in ``required_ppe``.

    Args:
        detections:   raw model output
        required_ppe: zone-level requirement e.g. ["helmet", "vest"]

    Returns:
        List of ViolationResult — one per person detected
    """
    results = []
    for det in detections:
        # Only flag missing PPE that this zone actually requires
        zone_missing = [
            ppe for ppe in det.missing_ppe
            if ppe in required_ppe
        ]
        results.append(ViolationResult(
            person_id=det.person_id,
            bbox=det.bbox,
            ppe_status=det.ppe_status,
            violation=len(zone_missing) > 0,
            missing_ppe=zone_missing,
            confidence=det.confidence,
        ))
    return results
