-- 0005_violation_video_and_event.sql
-- Phase 1 of the realtime violation pipeline:
--   * Add deferred video evidence (video_url) to violations.
--   * Track each violation by an inference-side event_id so the
--     "POST on start, PATCH on finalize" flow is idempotent and can
--     update media after the fact without creating duplicate rows.
--   * Enforce that every NEW violation row carries a snapshot_url; the
--     constraint is created NOT VALID so historical rows with NULL
--     snapshots remain accepted but every future INSERT/UPDATE must
--     supply one. The "no snapshot, no violation" invariant lives here.

ALTER TABLE public.violation
  ADD COLUMN IF NOT EXISTS video_url TEXT NULL;

ALTER TABLE public.violation
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT NULL;

ALTER TABLE public.violation
  ADD COLUMN IF NOT EXISTS event_id TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS violation_event_id_uidx
  ON public.violation (event_id)
  WHERE event_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'violation_snapshot_required'
      AND conrelid = 'public.violation'::regclass
  ) THEN
    ALTER TABLE public.violation
      ADD CONSTRAINT violation_snapshot_required
      CHECK (snapshot_url IS NOT NULL) NOT VALID;
  END IF;
END
$$;
