from dataclasses import dataclass
from typing import Optional

import numpy as np


@dataclass
class RawFrame:
    camera_id: str
    frame_id: str
    timestamp_ms: int
    data: np.ndarray
    source_fps: float = 0.0


@dataclass
class EnqueuedFrame:
    camera_id: str
    frame_id: str
    timestamp_ms: int
    jpeg_bytes: bytes
    width: int = 0
    height: int = 0
