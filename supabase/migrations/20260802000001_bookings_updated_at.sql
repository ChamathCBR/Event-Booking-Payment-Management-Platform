-- Migration: bookings.updatedAt change watermark
--
-- RECONCILES A DRIFT. This was applied to production by hand on 2026-08-02 and
-- has been live since, but the file only ever existed on the branch behind
-- PR #15, which was closed as superseded by PR #14. So production carried a
-- column and a trigger that no migration in this repo accounted for — meaning
-- the database could not be rebuilt from `supabase/migrations/`. This file
-- closes that gap. It is written to be safely re-runnable against the live
-- database (`add column if not exists` / `create or replace` / `drop trigger
-- if exists`), so applying it changes nothing where it is already present.
--
-- WHY
-- A server-owned change watermark lets a client poll for deltas (an
-- `id, updatedAt` scan, ~100 kB) instead of re-downloading the whole table
-- (~40 MB), which is what produced the 2026-07 egress overage. The delta-sync
-- client that would consume it was never merged (PR #15), so today the column
-- has a writer (this trigger) and no reader. It is kept because:
--   * it is already live and removing it is a bigger change than keeping it;
--   * `server/public-booking.js` and `tests/public-booking.test.ts` already
--     reference it defensively — the public read path explicitly excludes it
--     as a staff-only column, and a test asserts it is never selected. Dropping
--     the column would leave those guarding a field that no longer exists;
--   * it is the natural token for any future optimistic-concurrency work.
--
-- The column is deliberately NOT in the client's BOOKING_COLUMNS whitelist
-- (`store/shared.ts`): clients never write it, the trigger owns it, and the
-- inbound sync pipeline strips it before rows reach the store.
--
-- ROLLBACK
--   drop trigger if exists bookings_set_updated_at on public.bookings;
--   drop function if exists public.set_bookings_updated_at();
--   alter table public.bookings drop column if exists "updatedAt";
-- Check `server/public-booking.js` PUBLIC_BOOKING_EXCLUDED_KEYS and the
-- corresponding test first — both name this column.

alter table public.bookings
  add column if not exists "updatedAt" timestamptz not null default now();

create or replace function public.set_bookings_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new."updatedAt" = now();
  return new;
end;
$$;

drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at
  before update on public.bookings
  for each row
  execute function public.set_bookings_updated_at();
