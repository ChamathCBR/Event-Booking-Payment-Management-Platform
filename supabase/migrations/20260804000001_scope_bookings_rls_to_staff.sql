-- Migration: narrow the bookings RLS policies from "any authenticated user" to staff
--
-- APPLIED to production 2026-08-04. Supersedes the `.staged` version of this
-- file, which read the role from the JWT — see "WHY THE DESIGN CHANGED".
--
-- WHAT THIS FIXES
-- 20260708000001 replaced the anon policies with:
--     "Staff read access"   SELECT TO authenticated USING (true)
--     "Staff insert access" INSERT TO authenticated WITH CHECK (true)
--     "Staff update access" UPDATE TO authenticated USING (true) WITH CHECK (true)
-- Those are named "Staff" but authorize ANY authenticated Supabase session --
-- `authenticated` means "holds a valid GoTrue JWT", not "is a staff member".
-- The codebase already knew the difference: requireAdminRole in server/app.js
-- layers an app_metadata.role check on top of verifyAdmin precisely because
-- "verifyAdmin only proves the caller is *some* signed-in Supabase user".
-- The table itself had no equivalent layer, so the whole customer database
-- rested on `disable_signup` being true -- a dashboard checkbox that is not
-- version controlled and not covered by RLS or CI.
--
-- WHY THE DESIGN CHANGED  <<-- the interesting part
-- The staged version read the role from `request.jwt.claims`. That was correct
-- but unshippable without disruption: app_metadata is embedded in the JWT AT
-- ISSUANCE, so every session that signed in before the role backfill carried a
-- token with no claim and would have been refused. At apply time there were 68
-- live sessions and ZERO had been re-issued since the backfill -- applying the
-- staged version would have locked every signed-in staff member out of the
-- dashboard mid-shift.
--
-- Reading the role from auth.users keyed on auth.uid() instead removes that
-- coupling entirely: the check sees current database state, so the backfill took
-- effect immediately for every existing session and no re-login was required.
-- The generalisable point: a JWT claim is a SNAPSHOT taken at sign-in, so any
-- authorization rule that reads one inherits a rollout problem. Reading the
-- source of truth does not.
--
-- SECURITY DEFINER is required because `authenticated` cannot read auth.users
-- (verified: a direct select as that role fails with 42501). The function is
-- parameterless and scoped to auth.uid(), so a caller can only ever ask about
-- itself -- it cannot be used to probe other accounts. search_path is pinned
-- empty, which is mandatory for SECURITY DEFINER.
--
-- The break-glass on the owner address mirrors ADMIN_EMAIL_ALLOWLIST in
-- server/app.js and exists for the same reason: a missed account should degrade
-- to "the owner can still get in and fix it", not "nobody can get in".
--
-- VERIFIED AGAINST PRODUCTION AFTER APPLYING
--   real staff, stale pre-backfill JWT  -> 1,972 bookings visible (no lockout)
--   authenticated non-staff             ->     0 bookings visible (gap closed)
--   anon key, direct PostgREST select   ->   401 (earlier lockdown intact)
--   public customer endpoints           ->   unaffected (service_role is RLS-exempt)
--
-- ROLLBACK
--   drop policy if exists "Staff read access"   on public.bookings;
--   drop policy if exists "Staff insert access" on public.bookings;
--   drop policy if exists "Staff update access" on public.bookings;
--   create policy "Staff read access"   on public.bookings for select to authenticated using (true);
--   create policy "Staff insert access" on public.bookings for insert to authenticated with check (true);
--   create policy "Staff update access" on public.bookings for update to authenticated using (true) with check (true);
--   drop function if exists public.is_staff_session();
-- No GRANT is needed here (unlike 20260708000001's rollback): `authenticated`
-- keeps its table grants throughout, only the policy predicate changes.

create or replace function public.is_staff_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid()
      and u.raw_app_meta_data->>'role' in ('staff', 'admin')
  )
  or coalesce(
    lower(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
      = 'events@activegames.ae',
    false
  );
$$;

revoke all on function public.is_staff_session() from public;
revoke all on function public.is_staff_session() from anon;
grant execute on function public.is_staff_session() to authenticated, service_role;

drop policy if exists "Staff read access"   on public.bookings;
drop policy if exists "Staff insert access" on public.bookings;
drop policy if exists "Staff update access" on public.bookings;

create policy "Staff read access"   on public.bookings for select to authenticated using (public.is_staff_session());
create policy "Staff insert access" on public.bookings for insert to authenticated with check (public.is_staff_session());
create policy "Staff update access" on public.bookings for update to authenticated using (public.is_staff_session()) with check (public.is_staff_session());

-- DELETE is left alone deliberately: 20260708000000 already scoped it to
-- authenticated, and narrowing destructive access is a separate decision from
-- narrowing read/write. Revisit once this has been live without incident.
