-- Per-camera confidence threshold for inference requests.
ALTER TABLE public.camera
  ADD COLUMN IF NOT EXISTS detection_confidence DOUBLE PRECISION;

ALTER TABLE public.camera
  ADD CONSTRAINT camera_detection_confidence_range
  CHECK (
    detection_confidence IS NULL
    OR (detection_confidence >= 0.05 AND detection_confidence <= 1.0)
  );
