-- Migration: scope the bookings DELETE policy to staff
--
-- APPLIED to production 2026-08-04. Completes the set started in
-- 20260804000001 -- SELECT/INSERT/UPDATE were narrowed there, DELETE was
-- deliberately left for a separate decision because narrowing destructive
-- access deserves its own consideration rather than riding along.
--
-- BEFORE
--   "Staff delete access" FOR DELETE TO authenticated USING (true)
-- Named "Staff" but, like the other three before 20260804000001, authorizing
-- ANY authenticated session rather than staff specifically.
--
-- WHY THIS IS SAFE
-- Nothing in the application hard-deletes a booking. Verified by grep across
-- store/, components/, server/ and api/ at this commit: there is no
-- `.delete()` against `bookings` anywhere. Deletions are SOFT -- a status
-- change to 'cancelled'/'declined' via upsert. 20260708000000 reached the same
-- conclusion when it removed anonymous DELETE ("No code path in the app
-- performs a client-side hard DELETE of a booking ... removing anonymous
-- DELETE has zero functional impact"). This policy therefore guards a
-- capability that is currently unexercised, which is exactly when it is
-- cheapest to narrow.
--
-- VERIFIED BEFORE APPLYING
-- Against a throwaway row inside a rolled-back transaction:
--   non-staff authenticated session -> 0 rows deleted (refused)
--   real staff session              -> 1 row deleted  (still works)
-- Booking count confirmed unchanged at 1,972 afterwards.
--
-- ROLLBACK
--   drop policy if exists "Staff delete access" on public.bookings;
--   create policy "Staff delete access" on public.bookings
--     for delete to authenticated using (true);

drop policy if exists "Staff delete access" on public.bookings;

create policy "Staff delete access" on public.bookings
  for delete to authenticated
  using (private.is_staff_session());
