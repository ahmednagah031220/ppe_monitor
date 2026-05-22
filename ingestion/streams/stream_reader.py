"""
StreamReader strategy — swap RTSP, file, or mock sources without changing StreamManager.
"""

from abc import ABC, abstractmethod
from typing import Awaitable, Callable

import numpy as np

FrameCallback = Callable[[np.ndarray, str], Awaitable[None]]
ConnectionHealthCallback = Callable[[str | None, str | None], Awaitable[None]]


class StreamReader(ABC):
    """Lifecycle for a single camera / dev video source."""

    @abstractmethod
    async def start(self) -> None:
        """Begin producing frames (non-blocking)."""

    @abstractmethod
    async def stop(self) -> None:
        """Stop producing frames and release resources."""


# Backward-compatible alias used before the rename.
VideoSourceInterface = StreamReader
