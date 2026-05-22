from dataclasses import dataclass
from enum import Enum
from typing import Optional


class StreamState(str, Enum):
    CONNECTING = "connecting"
    ACTIVE = "active"
    RECONNECTING = "reconnecting"
    FAILED = "failed"
    STOPPED = "stopped"


@dataclass
class StreamConfig:
    camera_id: str
    stream_url: str
    target_fps: float = 5.0
    reconnect_backoff_seconds: float = 2.0
    max_reconnect_attempts: int = 10


@dataclass
class StreamStatus:
    camera_id: str
    state: StreamState
    frames_processed: int = 0
    last_error: Optional[str] = None
    reconnect_count: int = 0
