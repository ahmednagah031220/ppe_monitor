-- Active incident clustering: one unresolved row per person+zone+missing_ppe
-- is extended via last_seen_at + fingerprint anchors instead of inserting duplicates.

ALTER TABLE public.violation
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

UPDATE public.violation
SET last_seen_at = COALESCE(detected_at, NOW())
WHERE last_seen_at IS NULL;

ALTER TABLE public.violation
  ALTER COLUMN last_seen_at SET DEFAULT NOW();

ALTER TABLE public.violation
  ALTER COLUMN last_seen_at SET NOT NULL;

ALTER TABLE public.violation
  ADD COLUMN IF NOT EXISTS identity_fp_anchors JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.violation
SET identity_fp_anchors = jsonb_build_array(lower(trim(identity_fingerprint)))
WHERE identity_fingerprint IS NOT NULL
  AND trim(identity_fingerprint) <> ''
  AND identity_fp_anchors = '[]'::jsonb;

CREATE INDEX IF NOT EXISTS violation_zone_active_idx
  ON public.violation (zone_id, missing_ppe)
  WHERE resolved_at IS NULL AND zone_id IS NOT NULL;

COMMENT ON COLUMN public.violation.last_seen_at IS
  'Last activity for this open violation; used with exit timeout for dedupe / incident TTL.';
COMMENT ON COLUMN public.violation.identity_fp_anchors IS
  'JSON array of 16-char hex anchors; incoming fingerprints match if within cluster Hamming of any anchor.';
