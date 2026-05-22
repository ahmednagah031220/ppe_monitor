"""
Detection data shapes.

Runtime detector output still uses ``detectors.base.Detection``; import from here for
new code so ML implementations stay under ``detectors/``.
"""

from detectors.base import Detection, PPE_CLASSES

__all__ = ["Detection", "PPE_CLASSES"]
