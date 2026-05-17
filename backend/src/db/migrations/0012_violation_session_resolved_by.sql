-- Manual resolution audit trail on violation sessions.
ALTER TABLE violation_session
  ADD COLUMN IF NOT EXISTS resolved_by UUID;

CREATE INDEX IF NOT EXISTS violation_session_resolved_by_idx
  ON violation_session (resolved_by)
  WHERE resolved_by IS NOT NULL;

COMMENT ON COLUMN violation_session.resolved_by IS
  'User who manually confirmed or dismissed the session (never set by auto-expire).';
