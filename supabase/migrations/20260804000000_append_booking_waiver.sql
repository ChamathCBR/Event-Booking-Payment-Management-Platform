-- Migration: atomic waiver append
--
-- WHY
-- handleSubmitWaiver (server/public-booking.js) did a plain read-modify-write:
-- it SELECTed `waivers`, built `[...existing, new]` in JS, and issued an
-- unconditional `update ... where id = $1`. Two guests signing at check-in --
-- the normal case for this business, where a whole party signs at once on
-- different phones -- both read `waivers` at length N and both write a length
-- N+1 array containing only their own entry. The later write wins and the
-- earlier guest's SIGNED LIABILITY WAIVER is gone, behind a 200 and a success
-- screen. Nobody finds out until it is needed.
--
-- The `MAX_WAIVERS_PER_BOOKING` check raced identically: both requests saw
-- N < max and both proceeded.
--
-- WHY AN APPEND RATHER THAN A VERSION CHECK
-- A compare-and-swap on a version column (e.g. the `updatedAt` watermark) would
-- also close the race, but it still has an ABA window against concurrent STAFF
-- writes and it turns a lost write into a visible 409 the customer must retry.
-- Appending server-side inside the row lock has neither problem: concurrent
-- signers simply queue, and every waiver lands. `||` on jsonb is an append, so
-- the merge happens in the database against the current committed value rather
-- than against whatever the request happened to read.
--
-- The caller still validates and applies the recency guard first
-- (loadWritableBooking); this function owns only the write, and re-checks the
-- cap atomically because that is the part the caller cannot do safely.
--
-- ROLLBACK
--   drop function if exists public.append_booking_waiver(text, jsonb, jsonb, integer);
-- Revert server/public-booking.js to the read-modify-write in the same commit,
-- or handleSubmitWaiver will 500.

create or replace function public.append_booking_waiver(
  p_booking_id text,
  p_waiver jsonb,
  p_log_entry jsonb,
  p_max_waivers integer
) returns table (applied boolean, reason text, waiver_count integer)
language plpgsql
-- Every reference below is schema-qualified or pg_catalog, so an empty
-- search_path cannot be used to shadow anything. Matches the other functions here.
set search_path = ''
as $$
declare
  v_current jsonb;
  v_log jsonb;
begin
  -- Row lock: a second concurrent call for the same booking blocks here until
  -- the first commits, then reads the post-commit array rather than a stale one.
  select coalesce(b.waivers, '[]'::jsonb), coalesce(b."activityLog", '[]'::jsonb)
    into v_current, v_log
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if not found then
    return query select false, 'not_found'::text, 0;
    return;
  end if;

  -- Re-checked under the lock, so two simultaneous signers cannot both pass it.
  if jsonb_array_length(v_current) >= p_max_waivers then
    return query select false, 'limit_reached'::text, jsonb_array_length(v_current);
    return;
  end if;

  update public.bookings
  set waivers = v_current || jsonb_build_array(p_waiver),
      "activityLog" = case
        when p_log_entry is null then v_log
        else v_log || jsonb_build_array(p_log_entry)
      end
  where id = p_booking_id;

  return query select true, 'appended'::text, jsonb_array_length(v_current) + 1;
end;
$$;

-- Locked to the service role, same as record_stripe_payment. Note that
-- `revoke ... from public` alone is NOT sufficient: Supabase's default
-- privileges grant EXECUTE to anon and authenticated explicitly, and revoking
-- from PUBLIC does not touch those named grants.
revoke all on function public.append_booking_waiver(text, jsonb, jsonb, integer) from public;
revoke all on function public.append_booking_waiver(text, jsonb, jsonb, integer) from anon, authenticated;
grant execute on function public.append_booking_waiver(text, jsonb, jsonb, integer) to service_role;
