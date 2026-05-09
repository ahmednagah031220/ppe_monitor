-- 0001_service_heartbeat.sql
-- Owns the schema for public.service_heartbeat and locks it down with RLS.
--
-- Why RLS with no policies:
--   * The backend talks to Postgres via the pg pool as the table-owner role,
--     and table owners bypass RLS by default.
--   * PostgREST anon/authenticated roles must NOT read or write this table,
--     so denying them via RLS (no policy = deny-all) satisfies the Supabase
--     linter rule rls_disabled_in_public.
--   * If we ever want to expose this table to PostgREST clients, add explicit
--     policies in a follow-up migration.

CREATE TABLE IF NOT EXISTS public.service_heartbeat (
  service_name TEXT PRIMARY KEY,
  last_seen    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  meta         JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.service_heartbeat ENABLE ROW LEVEL SECURITY;
