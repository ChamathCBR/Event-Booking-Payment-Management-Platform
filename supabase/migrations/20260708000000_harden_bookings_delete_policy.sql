-- Migration: Harden bookings DELETE policy (security)
--
-- BEFORE: public.bookings had an RLS policy
--   "Allow public delete access"  FOR DELETE  TO public  USING (true)
-- Because the browser holds the PUBLIC anon key, this let ANYONE run
-- `DELETE FROM bookings` and wipe the entire customer / payments / waivers
-- database. No code path in the app performs a client-side hard DELETE of a
-- booking (deletions are soft — a status change to 'cancelled'/'declined' via
-- upsert), so removing anonymous DELETE has zero functional impact.
--
-- AFTER: only the `authenticated` role (staff signed in via Supabase Auth) may
-- delete, preserving any future staff hard-delete capability.
--
-- ROLLBACK (if ever needed):
--   DROP POLICY IF EXISTS "Staff delete access" ON public.bookings;
--   CREATE POLICY "Allow public delete access" ON public.bookings
--     FOR DELETE TO public USING (true);

DROP POLICY IF EXISTS "Allow public delete access" ON public.bookings;

CREATE POLICY "Staff delete access" ON public.bookings
  FOR DELETE TO authenticated
  USING (true);
