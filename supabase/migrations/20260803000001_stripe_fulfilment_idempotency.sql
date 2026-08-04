-- Closes a race between the two independent Stripe fulfilment paths that
-- write the same booking: api/stripe-webhook.js (checkout.session.completed)
-- and server/app.js's /api/verify-stripe-session (hit by the browser's
-- success redirect). Stripe fires the webhook and the redirect close together
-- by design, and both paths previously did a plain read -> in-app dedup check
-- -> update with no row lock and no DB constraint, so both could read before
-- either wrote: both pass the dedup check, both append a transaction for the
-- same payment_intent, and whichever write lands second overwrites the
-- first's totals while both independently send a confirmation email.
--
-- This function makes the read-check-write a single atomic statement. The
-- `for update` in the CTE takes a real row lock: a second concurrent call
-- targeting the same booking blocks until the first commits, then the
-- `not exists` guard re-evaluates against the NOW-COMMITTED transactions
-- array -- so the loser always sees the winner's write and correctly no-ops,
-- instead of overwriting it. This is standard Postgres UPDATE semantics
-- (the WHERE clause is re-checked after the row lock is granted), not a new
-- mechanism, and needs no advisory lock.
--
-- Deliberately scoped to only THIS race (two writers recording the SAME
-- stripePaymentIntentId). It does not solve the broader "any two concurrent
-- writers to bookings.transactions" lost-update problem (e.g. a genuine
-- staff edit landing at the same moment as a payment) -- that is a separate,
-- already-flagged issue across multiple endpoints and needs its own,
-- larger optimistic-concurrency design.
--
-- The money math (deposit/remainingPayment) is intentionally NOT duplicated
-- here. It stays in JS (recomputeBillingTotals in api/stripe-webhook.js,
-- mirrored inline in server/app.js) so the webhook, the checkout-return path,
-- and the UI (store/slices/billingSlice.ts) never disagree about what a
-- booking owes. This function's only job is applying an already-computed
-- candidate payload atomically and conditionally.

create or replace function public.record_stripe_payment(
  p_booking_id text,
  p_payment_intent_id text,
  p_transactions jsonb,
  p_deposit numeric,
  p_remaining_payment numeric,
  p_confirmed_date text,
  p_activity_log jsonb
) returns table (booking_id text, previous_status text, applied boolean)
language plpgsql
-- Pinned empty search_path, matching set_updated_at and set_bookings_updated_at
-- (this was the only function in `public` without it). Every reference below is
-- already schema-qualified, so nothing in the body can be shadowed by a caller's
-- search_path. Required for the security advisor's mutable-search_path lint too.
set search_path = ''
as $$
begin
  return query
  with locked as (
    select b.status, b.transactions as current_transactions
    from public.bookings b
    where b.id = p_booking_id
    for update
  )
  update public.bookings b
  set
    status = 'confirmed',
    "confirmedDate" = p_confirmed_date,
    transactions = p_transactions,
    deposit = p_deposit,
    "remainingPayment" = p_remaining_payment,
    "activityLog" = p_activity_log
  from locked
  where b.id = p_booking_id
    and (
      p_payment_intent_id is null
      or not exists (
        select 1
        from jsonb_array_elements(coalesce(locked.current_transactions, '[]'::jsonb)) t
        where t->>'stripePaymentIntentId' = p_payment_intent_id
      )
    )
  returning b.id, locked.status, true;
end;
$$;

-- Defense in depth, following the pattern in 20260803000000_health_state.sql and
-- 20260708000001_lockdown_bookings_anon_access.sql: this function reads/writes
-- bookings as its CALLER (no SECURITY DEFINER), so it must not be reachable
-- except via the service-role key (server/app.js, api/stripe-webhook.js).
--
-- Both statements are required, and `from public` alone is NOT enough — that is
-- the trap this migration originally fell into. Supabase ships
--   alter default privileges in schema public grant all on functions
--     to postgres, anon, authenticated, service_role;
-- so a newly created function gets EXPLICIT execute grants for anon and
-- authenticated, in addition to the implicit PUBLIC one. `revoke ... from public`
-- removes only the implicit grant and silently leaves the two named ones intact
-- (verified against prod: has_function_privilege stayed true for both). Every
-- other lockdown migration in this repo names the roles for exactly this reason.
revoke all on function public.record_stripe_payment(text, text, jsonb, numeric, numeric, text, jsonb) from public;
revoke all on function public.record_stripe_payment(text, text, jsonb, numeric, numeric, text, jsonb) from anon, authenticated;
grant execute on function public.record_stripe_payment(text, text, jsonb, numeric, numeric, text, jsonb) to service_role;

-- ROLLBACK
--   drop function if exists public.record_stripe_payment(text, text, jsonb, numeric, numeric, text, jsonb);
-- Dropping is safe only once no deployed code calls it — api/stripe-webhook.js
-- and server/app.js both .rpc() it, so revert those first or fulfilment 500s.
