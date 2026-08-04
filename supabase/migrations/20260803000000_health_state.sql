-- Migration: health_state — one row remembering the last observed production health
--
-- WHY
-- ---
-- api/cron-healthcheck.js probes production on a schedule and emails on failure.
-- Without somewhere to remember the previous verdict it would email on EVERY
-- failing run, so a multi-hour outage floods the inbox and trains everyone to
-- ignore the alerts. This table lets the cron alert only on a STATE CHANGE:
-- once when something breaks, once when it recovers.
--
-- Deliberately a single row (id = 'production'). This is a latch, not a log —
-- Vercel already retains run history, and an append-only table here would grow
-- unbounded for no benefit.
--
-- ACCESS
-- ------
-- RLS is enabled with NO policies, so the anon/authenticated roles cannot read
-- or write it at all. Only the service role (which bypasses RLS) touches this,
-- which is exactly what the cron uses. Table-level grants are revoked too so
-- PostgREST does not expose it.
--
-- ROLLBACK:
--   DROP TABLE IF EXISTS public.health_state;

create table if not exists public.health_state (
  id          text primary key,
  status      text        not null check (status in ('ok', 'degraded')),
  detail      text,
  changed_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.health_state is
  'Single-row latch for api/cron-healthcheck.js so alerts fire on state change, not every run.';

alter table public.health_state enable row level security;

-- No policies: anon/authenticated get nothing. Service role bypasses RLS.
revoke all on public.health_state from anon, authenticated;
