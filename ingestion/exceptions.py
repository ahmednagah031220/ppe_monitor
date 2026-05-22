class IngestionError(Exception):
    """Base for all ingestion-service errors."""


class StreamConnectionError(IngestionError):
    """Raised when an RTSP stream cannot be opened."""


class FrameEnqueueError(IngestionError):
    """Raised when a frame cannot be published to the queue."""
