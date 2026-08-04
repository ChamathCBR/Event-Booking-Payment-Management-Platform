-- ============================================================================
-- READY TO APPLY once the PR series below is deployed and verified in production.
--
-- Prerequisite status (2026-08-02):
--   [x] GET /api/public-booking + the three Client*Views read through it   (PR 1)
--   [x] submit-waiver / proposal-response / request-addons endpoints,
--       outbound sync + billing direct-write gated off public routes       (PR 2)
--   [x] Stripe fulfilment is server-only; no client-side payment writes    (PR 3)
-- Apply only AFTER those are live and the four customer flows are verified
-- against production.
--
-- WHAT THIS FIXES
-- ---------------
-- public.bookings currently has RLS policies that grant the `public` role
-- (which includes the unauthenticated `anon` role used by the browser bundle)
-- unrestricted SELECT / INSERT / UPDATE:
--     "Allow public read access"    SELECT  USING (true)
--     "Allow public insert access"  INSERT  WITH CHECK (true)
--     "Allow public update access"  UPDATE  USING (true) WITH CHECK (true)
-- Because the Supabase ANON key is shipped publicly in the client bundle,
-- anyone can `select('*')` the entire customer database (PII, payment
-- transactions, signed waivers incl. minors' guardian data) and rewrite any
-- row. This migration removes ALL anonymous access; only authenticated staff
-- (Supabase Auth session) may touch the table. Public customer pages must then
-- go through server endpoints that use the service-role key (which bypasses RLS).
--
-- PREREQUISITE (must deploy FIRST, or this breaks the public pages)
-- ----------------------------------------------------------------
-- The public customer pages currently read/write bookings directly via anon:
--   * ClientProposalLandingView / ClientWaiverView / ClientDashboardView
--       -> supabase.from('bookings').select('*').eq('id', id)     (anon READ)
--   * store.ts outbound useStore.subscribe -> supabase.from('bookings').upsert()
--       fires on public routes for: waiver signing, proposal confirm/decline,
--       pending-addon requests                                    (anon WRITE)
-- Before applying this migration you must:
--   1. Add server endpoints (service role):
--        GET  /api/public-booking?id=...   -> returns ONLY client-safe fields
--        POST /api/submit-waiver           -> validate + append a waiver
--        POST /api/proposal-response       -> confirm/decline
--        POST /api/request-addons          -> stage pendingAddons
--   2. Switch the three Client*View components to fetch via /api/public-booking.
--   3. Gate the outbound sync so it never writes on `_isPublicRoute`
--        (public writes now go through the endpoints above).
--   4. Deploy, and verify a real proposal/waiver/deposit flow end-to-end.
-- Only then rename this file to `.sql` and apply it.
--
-- ROLLBACK
-- --------
--   DROP POLICY IF EXISTS "Staff read access"   ON public.bookings;
--   DROP POLICY IF EXISTS "Staff insert access" ON public.bookings;
--   DROP POLICY IF EXISTS "Staff update access" ON public.bookings;
--   CREATE POLICY "Allow public read access"   ON public.bookings FOR SELECT TO public USING (true);
--   CREATE POLICY "Allow public insert access" ON public.bookings FOR INSERT TO public WITH CHECK (true);
--   CREATE POLICY "Allow public update access" ON public.bookings FOR UPDATE TO public USING (true) WITH CHECK (true);
--   GRANT SELECT, INSERT, UPDATE ON public.bookings TO anon;
--
-- That last GRANT is REQUIRED and was missing from earlier drafts of this
-- header. RLS is enforced on top of table grants, so restoring the policies
-- alone leaves anon with no privilege to attempt a query at all — the rollback
-- would appear to run cleanly and the public pages would stay broken.
-- ============================================================================

DROP POLICY IF EXISTS "Allow public read access"   ON public.bookings;
DROP POLICY IF EXISTS "Allow public insert access" ON public.bookings;
DROP POLICY IF EXISTS "Allow public update access" ON public.bookings;
-- (DELETE was already scoped to authenticated in 20260708000000_harden_bookings_delete_policy.sql)

CREATE POLICY "Staff read access"   ON public.bookings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff insert access" ON public.bookings FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Staff update access" ON public.bookings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Defense in depth: also drop the table-level grants for the anon role so
-- PostgREST does not expose the table to the anon key at all (RLS is enforced
-- on top of grants; removing the grant means the anon key cannot even attempt a
-- query). The `authenticated` role keeps its grants.
REVOKE SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.bookings FROM anon;

-- Ensure RLS is on (it already is; belt-and-suspenders).
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
