-- Idempotent add of detection_confidence range constraint (0003 may fail on re-apply).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'camera_detection_confidence_range'
      AND conrelid = 'public.camera'::regclass
  ) THEN
    ALTER TABLE public.camera
      ADD CONSTRAINT camera_detection_confidence_range
      CHECK (
        detection_confidence IS NULL
        OR (detection_confidence >= 0.05 AND detection_confidence <= 1.0)
      );
  END IF;
END $$;
