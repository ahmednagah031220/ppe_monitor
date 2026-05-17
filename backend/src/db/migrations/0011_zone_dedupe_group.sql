-- Logical zone grouping: cameras in zones sharing dedupe_group_key dedupe violations together.
ALTER TABLE zone
  ADD COLUMN IF NOT EXISTS dedupe_group_key TEXT;

CREATE INDEX IF NOT EXISTS zone_dedupe_group_key_idx
  ON zone (dedupe_group_key)
  WHERE dedupe_group_key IS NOT NULL;

-- Default each zone to its own group until renamed / updated via API.
UPDATE zone
SET dedupe_group_key = id::text
WHERE dedupe_group_key IS NULL;
