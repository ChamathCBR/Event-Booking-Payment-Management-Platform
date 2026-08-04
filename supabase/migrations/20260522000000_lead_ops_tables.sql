-- Lead response automation support tables.
-- Apply before enabling webhook inquiry automation in production.

create extension if not exists pgcrypto;

create table if not exists public.lead_source_events (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_event_id text,
  source_thread_id text,
  received_at timestamptz not null default now(),
  customer_identity jsonb not null default '{}'::jsonb,
  raw_payload jsonb not null default '{}'::jsonb,
  normalized jsonb not null default '{}'::jsonb,
  parse_status text not null default 'pending' check (
    parse_status in ('pending', 'parsed', 'partial', 'duplicate', 'failed', 'ignored')
  ),
  error_message text,
  inquiry_booking_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_event_id)
);

create index if not exists lead_source_events_received_at_idx
  on public.lead_source_events (received_at desc);

create index if not exists lead_source_events_source_thread_idx
  on public.lead_source_events (source, source_thread_id);

create table if not exists public.message_threads (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_thread_id text not null,
  inquiry_booking_id text,
  customer_identity jsonb not null default '{}'::jsonb,
  latest_customer_message text,
  latest_agent_response text,
  latest_summary text,
  last_message_at timestamptz,
  status text not null default 'open' check (
    status in ('open', 'waiting_on_customer', 'waiting_on_staff', 'proposal_sent', 'closed', 'spam')
  ),
  next_action text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_thread_id)
);

create index if not exists message_threads_inquiry_booking_idx
  on public.message_threads (inquiry_booking_id);

create table if not exists public.lead_tasks (
  id uuid primary key default gen_random_uuid(),
  inquiry_booking_id text,
  source_thread_id text,
  task_type text not null check (
    task_type in ('reply_due', 'follow_up', 'human_review', 'payment_link', 'proposal', 'integration_failure')
  ),
  title text not null,
  details text,
  due_at timestamptz not null,
  owner text,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'snoozed', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lead_tasks_due_idx
  on public.lead_tasks (status, due_at asc);

create table if not exists public.agent_response_audits (
  id uuid primary key default gen_random_uuid(),
  inquiry_booking_id text,
  source text not null,
  source_thread_id text,
  channel text not null,
  customer_message text,
  knowledge_fact_keys text[] not null default '{}',
  knowledge_snapshot jsonb not null default '{}'::jsonb,
  draft_response text not null,
  confidence text not null default 'needs_review' check (
    confidence in ('auto_send_safe', 'staff_review', 'needs_review', 'blocked')
  ),
  review_reasons text[] not null default '{}',
  sent_at timestamptz,
  approved_by text,
  rejected_by text,
  rejection_reason text,
  created_at timestamptz not null default now()
);

create index if not exists agent_response_audits_inquiry_idx
  on public.agent_response_audits (inquiry_booking_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_lead_source_events_updated_at on public.lead_source_events;
create trigger set_lead_source_events_updated_at
before update on public.lead_source_events
for each row execute function public.set_updated_at();

drop trigger if exists set_message_threads_updated_at on public.message_threads;
create trigger set_message_threads_updated_at
before update on public.message_threads
for each row execute function public.set_updated_at();

drop trigger if exists set_lead_tasks_updated_at on public.lead_tasks;
create trigger set_lead_tasks_updated_at
before update on public.lead_tasks
for each row execute function public.set_updated_at();

alter table public.lead_source_events enable row level security;
alter table public.message_threads enable row level security;
alter table public.lead_tasks enable row level security;
alter table public.agent_response_audits enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.lead_source_events to service_role;
grant select, insert, update, delete on public.message_threads to service_role;
grant select, insert, update, delete on public.lead_tasks to service_role;
grant select, insert, update, delete on public.agent_response_audits to service_role;
