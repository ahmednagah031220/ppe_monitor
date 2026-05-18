-- Runtime RTSP connectivity (reported by ingestion); separate from admin enable flag `status`.

ALTER TABLE camera
  ADD COLUMN IF NOT EXISTS connection_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (connection_status IN ('connected', 'disconnected', 'unreachable', 'unknown')),
  ADD COLUMN IF NOT EXISTS connection_checked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS connection_error TEXT,
  ADD COLUMN IF NOT EXISTS last_frame_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS camera_connection_status_idx
  ON camera (connection_status)
  WHERE status = 'active';

COMMENT ON COLUMN camera.connection_status IS
  'Ingestion-reported stream health: connected | disconnected | unreachable | unknown';
COMMENT ON COLUMN camera.status IS
  'Admin intent: active (enabled) | inactive (disabled) | error (flagged)';
