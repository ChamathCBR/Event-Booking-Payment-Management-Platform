-- Migration: remove anon/authenticated grants from the lead-ops tables
--
-- APPLIED to production 2026-08-04.
--
-- WHY — and this is NOT purely defence in depth
-- 20260522000000 created the four lead-ops tables, enabled RLS on each, and
-- granted to service_role, but never revoked Supabase's default table grants.
-- So `anon` and `authenticated` both held the full set --
-- SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER -- on
-- lead_source_events, lead_tasks, message_threads and agent_response_audits
-- (4,263 rows of inbound-lead history and customer message threads at the time
-- of writing). Later migrations (bookings, health_state) added the revoke; these
-- predate that pattern.
--
-- The usual reasoning is "RLS is enabled with no policies, so everything is
-- denied anyway". That is true for SELECT/INSERT/UPDATE/DELETE -- and FALSE for
-- TRUNCATE. TRUNCATE is a table-level operation that RLS does not mediate at
-- all; the grant is the only thing standing in front of it. Verified rather
-- than assumed, on a throwaway table configured identically (RLS on, no
-- policies, full grant to authenticated):
--     SELECT   as authenticated -> 0 rows visible   (RLS blocked)
--     DELETE   as authenticated -> 0 rows deleted   (RLS blocked)
--     TRUNCATE as authenticated -> SUCCEEDED, table emptied
-- So these tables were one TRUNCATE away from being wiped by any holder of
-- those roles, with RLS providing no protection.
--
-- Reachability, stated honestly: PostgREST does not expose TRUNCATE, so this
-- was not reachable through the REST API with the public anon key. Exploiting
-- it would have needed a direct Postgres connection as one of those roles,
-- which Supabase does not normally hand out. Real gap, low reachability --
-- worth closing, not worth alarm.
--
-- WHY THIS IS SAFE
-- Nothing reaches these tables with the anon or authenticated key. The only
-- consumers are api/webhook-inquiry.js and api/lead-ops-support.js, both
-- server-side; getSupabaseConfig() in the former THROWS in production unless
-- SUPABASE_SERVICE_ROLE_KEY is a valid service_role JWT. Its anon fallback
-- applies only outside production, and that path was already non-functional
-- because RLS with no policies blocks an anon INSERT regardless -- so this
-- changes the error, not the outcome.
--
-- VERIFIED AFTER APPLYING
--   service_role select on lead_source_events -> 200 (webhook path intact)
--   anon select                               -> 401
--   anon insert                               -> 401
--   row counts unchanged: 2078 / 765 / 956 / 464
--
-- ROLLBACK
--   grant all on public.lead_source_events, public.lead_tasks,
--                public.message_threads, public.agent_response_audits
--     to anon, authenticated;

revoke all on public.lead_source_events    from anon, authenticated;
revoke all on public.lead_tasks            from anon, authenticated;
revoke all on public.message_threads       from anon, authenticated;
revoke all on public.agent_response_audits from anon, authenticated;

-- Restated explicitly so the intended access is visible in one place, and so a
-- future `revoke all ... from public` cannot strip the server's own access.
grant select, insert, update, delete on public.lead_source_events    to service_role;
grant select, insert, update, delete on public.lead_tasks            to service_role;
grant select, insert, update, delete on public.message_threads       to service_role;
grant select, insert, update, delete on public.agent_response_audits to service_role;
