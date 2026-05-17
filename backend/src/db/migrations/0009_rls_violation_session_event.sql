-- Deny PostgREST/anon/authenticated access; backend pool owner bypasses RLS.
-- Matches 0002_lock_internal_tables.sql and satisfies Supabase database linter.

ALTER TABLE public.violation_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violation_event ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS violation_session_deny_all ON public.violation_session;
CREATE POLICY violation_session_deny_all
  ON public.violation_session
  FOR ALL
  TO public
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS violation_event_deny_all ON public.violation_event;
CREATE POLICY violation_event_deny_all
  ON public.violation_event
  FOR ALL
  TO public
  USING (false)
  WITH CHECK (false);
