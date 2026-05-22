"""Typed errors for the inference service."""


class InferenceError(Exception):
    """Base for all inference-service errors."""


class ModelLoadError(InferenceError):
    """Raised when the ML model file cannot be loaded."""


class DetectionError(InferenceError):
    """Raised when inference fails on a frame."""


class StorageError(InferenceError):
    """Raised when snapshot or video storage fails."""
