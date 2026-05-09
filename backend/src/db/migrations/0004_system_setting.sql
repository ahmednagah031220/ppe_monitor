-- 0004_system_setting.sql
-- Generic key/value table for runtime-mutable settings managed via the API.
-- The first row seeded here is `confidence_min`, the global YOLO detection
-- threshold defaulted to 0.35. Admin-only PATCH writes through the backend.
--
-- RLS deny-all mirrors the pattern in 0002_lock_internal_tables.sql so the
-- table never gets exposed via PostgREST anon/authenticated. The backend pool
-- is the table owner and bypasses RLS for legitimate writes.

CREATE TABLE IF NOT EXISTS public.system_setting (
  key        TEXT        PRIMARY KEY,
  value      JSONB       NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID        NULL
);

ALTER TABLE public.system_setting ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS system_setting_deny_all ON public.system_setting;
CREATE POLICY system_setting_deny_all
  ON public.system_setting
  FOR ALL
  TO public
  USING (false)
  WITH CHECK (false);

INSERT INTO public.system_setting (key, value)
VALUES ('confidence_min', '0.35'::jsonb)
ON CONFLICT (key) DO NOTHING;
