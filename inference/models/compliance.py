"""Compliance evaluation result shapes (zone-required PPE)."""

from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class ComplianceViolation:
    violation_type: str
    confidence: float
    identity_fingerprint: Optional[str] = None


@dataclass
class ComplianceResult:
    camera_id: str
    compliant: bool
    violations: List[ComplianceViolation] = field(default_factory=list)
    person_count: int = 0
