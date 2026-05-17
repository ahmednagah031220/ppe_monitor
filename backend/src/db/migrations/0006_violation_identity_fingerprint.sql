-- Appearance fingerprint (64-bit hex) for cross-camera / temporal deduplication.
ALTER TABLE public.violation
  ADD COLUMN IF NOT EXISTS identity_fingerprint VARCHAR(32) NULL;

COMMENT ON COLUMN public.violation.identity_fingerprint IS
  '64-bit dHash-style fingerprint of the violating person crop at trigger time; used for dedupe.';

CREATE INDEX IF NOT EXISTS violation_zone_detected_idx
  ON public.violation (zone_id, detected_at DESC)
  WHERE zone_id IS NOT NULL;
