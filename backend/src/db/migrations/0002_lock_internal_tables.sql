-- 0002_lock_internal_tables.sql
-- Internal-only tables. The backend writes via the table-owner pool, which
-- bypasses RLS. PostgREST anon/authenticated must NEVER read or write either
-- table, so we add an explicit deny-all policy. This drives the Supabase
-- linter green on both rls_disabled_in_public and rls_enabled_no_policy.
--
-- Idempotent: DROP POLICY IF EXISTS + CREATE POLICY makes re-runs safe.
-- We do NOT use ALTER TABLE ... FORCE ROW LEVEL SECURITY here, because that
-- would also block the table-owner role and break backend writes.

DROP POLICY IF EXISTS service_heartbeat_deny_all ON public.service_heartbeat;
CREATE POLICY service_heartbeat_deny_all
  ON public.service_heartbeat
  FOR ALL
  TO public
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS migrations_deny_all ON public._migrations;
CREATE POLICY migrations_deny_all
  ON public._migrations
  FOR ALL
  TO public
  USING (false)
  WITH CHECK (false);
