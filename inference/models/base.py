from abc import ABC, abstractmethod
from dataclasses import dataclass
import numpy as np


PPE_CLASSES = ["helmet", "vest", "gloves", "goggles", "boots"]


@dataclass
class Detection:
    person_id: str
    bbox: list[float]          # [x, y, w, h]
    ppe_status: dict[str, bool]  # {"helmet": True, "vest": False, ...}
    confidence: float
    violation: bool
    missing_ppe: list[str]


class PPEDetector(ABC):
    """
    Abstract base class for all PPE detection models.
    Swap implementations via MODEL_CLASS env var without touching service logic.
    """

    @abstractmethod
    def detect(self, frame: np.ndarray, confidence_threshold: float | None = None) -> list[Detection]:
        """
        Run detection on a single BGR frame.

        Args:
            frame: numpy array of shape (H, W, 3) in BGR format

        Returns:
            List of Detection objects, one per person detected
        """
        ...

    @abstractmethod
    def warmup(self) -> None:
        """Run a dummy inference to warm up the model on startup."""
        ...
