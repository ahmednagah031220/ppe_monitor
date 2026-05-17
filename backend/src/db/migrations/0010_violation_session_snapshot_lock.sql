ALTER TABLE public.violation_session
  ADD COLUMN IF NOT EXISTS snapshot_locked BOOLEAN NOT NULL DEFAULT false;
