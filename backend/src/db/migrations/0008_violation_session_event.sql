-- Session + immutable violation events (delta-only persistence model).

CREATE TABLE IF NOT EXISTS violation_session (
  id UUID PRIMARY KEY,
  zone_id UUID NOT NULL REFERENCES zone(id) ON DELETE CASCADE,
  person_key TEXT NOT NULL,
  owner_camera_id UUID REFERENCES camera(id) ON DELETE SET NULL,
  state TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (state IN ('ACTIVE', 'UPDATED', 'RESOLVED', 'EXPIRED')),
  active_missing_ppe TEXT[] NOT NULL DEFAULT '{}',
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  identity_fingerprint CHAR(16),
  canonical_inference_event_id TEXT,
  video_url TEXT,
  thumbnail_url TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS violation_session_zone_person_active_uidx
  ON violation_session (zone_id, person_key)
  WHERE state IN ('ACTIVE', 'UPDATED');

CREATE INDEX IF NOT EXISTS violation_session_zone_last_seen_idx
  ON violation_session (zone_id, last_seen_at DESC)
  WHERE state IN ('ACTIVE', 'UPDATED');

CREATE INDEX IF NOT EXISTS violation_session_canonical_event_idx
  ON violation_session (canonical_inference_event_id)
  WHERE canonical_inference_event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS violation_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES violation_session(id) ON DELETE CASCADE,
  violation_type TEXT NOT NULL,
  zone_id UUID NOT NULL REFERENCES zone(id) ON DELETE CASCADE,
  camera_id UUID REFERENCES camera(id) ON DELETE SET NULL,
  snapshot_url TEXT NOT NULL,
  confidence REAL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  idempotency_key TEXT NOT NULL,
  CONSTRAINT violation_event_type_allowed CHECK (
    violation_type IN ('helmet', 'vest', 'gloves', 'goggles', 'boots')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS violation_event_session_type_uidx
  ON violation_event (session_id, violation_type);

CREATE UNIQUE INDEX IF NOT EXISTS violation_event_idempotency_key_uidx
  ON violation_event (idempotency_key);

CREATE INDEX IF NOT EXISTS violation_event_session_id_idx
  ON violation_event (session_id);

CREATE INDEX IF NOT EXISTS violation_event_zone_detected_idx
  ON violation_event (zone_id, detected_at DESC);

CREATE INDEX IF NOT EXISTS violation_event_detected_at_idx
  ON violation_event (detected_at DESC);

CREATE INDEX IF NOT EXISTS violation_event_created_at_idx
  ON violation_event (created_at DESC);

CREATE INDEX IF NOT EXISTS violation_event_violation_type_idx
  ON violation_event (violation_type);

COMMENT ON TABLE violation_session IS
  'One tracked person in a zone; holds mutable active_missing_ppe and lifecycle state.';
COMMENT ON TABLE violation_event IS
  'Immutable log of a newly introduced missing-PPE type for a session (analytics + alerts).';
