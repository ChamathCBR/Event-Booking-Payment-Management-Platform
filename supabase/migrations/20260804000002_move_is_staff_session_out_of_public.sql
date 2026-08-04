-- Migration: move is_staff_session() out of the PostgREST-exposed schema
--
-- APPLIED to production 2026-08-04, immediately after 20260804000001.
--
-- WHY
-- Supabase's security advisor flagged the function that migration introduced:
--   "Function `public.is_staff_session()` can be executed by the `authenticated`
--    role as a SECURITY DEFINER function via /rest/v1/rpc/is_staff_session."
-- PostgREST exposes every callable function in `public`, so putting a
-- SECURITY DEFINER helper there publishes it as an API endpoint as a side effect.
--
-- The obvious remedy -- revoke EXECUTE from `authenticated` -- does NOT work,
-- and that is worth recording because it is not obvious: an RLS policy
-- expression is evaluated with the QUERYING role's privileges, so revoking the
-- grant breaks the policy outright. Verified: with the grant removed, a staff
-- session selecting from bookings fails with
--   "ERROR: permission denied for function is_staff_session".
-- The grant is mandatory for the policy to function at all.
--
-- Moving the function to a schema PostgREST does not expose keeps the grant
-- (so policies still work) while removing the RPC endpoint. `private` is not in
-- the exposed-schema list, so private.is_staff_session() is unreachable over
-- the REST API.
--
-- To be clear about the actual risk being closed: this function is
-- parameterless and scoped to auth.uid(), so a caller could only ever ask
-- "am I staff?" about themselves -- something already inferable by trying to
-- read bookings. The exposure was negligible; this is tidying an
-- externally-visible warning and removing a foothold, not patching a breach.
--
-- VERIFIED AFTER APPLYING
--   staff session      -> 1,972 bookings visible (unchanged)
--   non-staff session  ->     0 bookings visible (unchanged)
--   public.is_staff_session no longer exists
--   advisor: the SECURITY DEFINER warning is cleared
--
-- ROLLBACK
--   Recreate the function in `public` exactly as 20260804000001 defines it,
--   repoint the three policies at public.is_staff_session(), then
--   drop function if exists private.is_staff_session();
--   drop schema if exists private;

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_staff_session()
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

revoke all on function private.is_staff_session() from public;
grant execute on function private.is_staff_session() to authenticated, service_role;

drop policy if exists "Staff read access"   on public.bookings;
drop policy if exists "Staff insert access" on public.bookings;
drop policy if exists "Staff update access" on public.bookings;

create policy "Staff read access"   on public.bookings for select to authenticated using (private.is_staff_session());
create policy "Staff insert access" on public.bookings for insert to authenticated with check (private.is_staff_session());
create policy "Staff update access" on public.bookings for update to authenticated using (private.is_staff_session()) with check (private.is_staff_session());

drop function if exists public.is_staff_session();
