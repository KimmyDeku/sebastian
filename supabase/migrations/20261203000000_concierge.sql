-- Sebastian Concierge (CLAUDE.md sections 3, 4, 5 and 8). Run once in Supabase (SQL Editor). Safe to run again.
-- Users can read their own records; only Sebastian's server writes (RLS, section 8.7).
-- Google connections reuse calendar_connections (encrypted tokens) from the Calendar Agent: no duplicate table.

create table if not exists public.concierge_sessions (
  id uuid primary key default gen_random_uuid(),
  public_session_ref text not null unique,                 -- non-guessable reference shown to the user
  user_id uuid not null references auth.users(id) on delete cascade,
  service_type text not null check (service_type in ('booking','discover','scheduling')),
  task_title text not null,
  task_summary text,
  task_spec jsonb not null,
  state text not null default 'created' check (state in ('created','understanding','awaiting_clarification','checking_permissions','preparing','executing','reviewing','awaiting_selection','awaiting_approval','approved','completing','verifying','completed','research_completed','needs_attention','failed','cancelled','expired')),
  service_status text,                                     -- e.g. booking_confirmed, booking_unknown (5.13)
  execution_mode text not null default 'provider_api' check (execution_mode in ('provider_api','browser','mixed','manual_handoff')),
  current_step text,
  paused_at timestamptz,
  locked_until timestamptz,                                -- short lease so one worker runs a step at a time
  result jsonb not null default '{}'::jsonb,
  last_error_code text,
  last_error_message text,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);
create index if not exists concierge_sessions_user on public.concierge_sessions (user_id, created_at desc);

create table if not exists public.concierge_session_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,                                -- instruction | intent | action | outcome | state | approval | error
  actor_type text not null check (actor_type in ('user','agent','provider','system','worker')),
  occurred_at timestamptz not null default now(),
  step_id text,
  provider_name text,
  action_type text,
  target text,
  intent_summary text,
  result_status text check (result_status in ('completed','running','pending','failed','skipped','needs_user_action')),
  result_summary text,
  risk_level text check (risk_level in ('R0','R1','R2','R3','human')),
  approval_id uuid,
  evidence_id uuid,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists concierge_events_session on public.concierge_session_events (session_id, id);

create table if not exists public.concierge_approvals (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  action_type text not null,
  risk_level text not null check (risk_level in ('R2','R3')),
  provider_name text not null,
  target_summary text not null,
  action_snapshot jsonb not null,                          -- immutable (enforced below)
  snapshot_hash text not null,
  amount numeric(14,2),
  currency text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired','invalidated')),
  requested_at timestamptz not null default now(),
  expires_at timestamptz,
  decided_at timestamptz,
  decided_by uuid,
  decision_reason text
);
create index if not exists concierge_approvals_session on public.concierge_approvals (session_id, requested_at desc);
-- The approved snapshot can never be changed after creation (4.2).
create or replace function public.concierge_snapshot_immutable() returns trigger language plpgsql as $$
begin
  if new.action_snapshot is distinct from old.action_snapshot or new.snapshot_hash is distinct from old.snapshot_hash
     or new.amount is distinct from old.amount or new.currency is distinct from old.currency or new.session_id is distinct from old.session_id then
    raise exception 'approval snapshots are immutable';
  end if;
  return new;
end $$;
drop trigger if exists concierge_snapshot_immutable on public.concierge_approvals;
create trigger concierge_snapshot_immutable before update on public.concierge_approvals for each row execute function public.concierge_snapshot_immutable();

create table if not exists public.concierge_artifacts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  artifact_type text not null check (artifact_type in ('screenshot','itinerary','provider_receipt','map_snapshot','approval_snapshot','report')),
  storage_path text,
  provider_reference text,
  mime_type text,
  content jsonb,
  sensitivity text not null default 'normal' check (sensitivity in ('normal','personal','restricted')),
  sanitized_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  retention_until timestamptz
);

-- Booking (8.6)
create table if not exists public.flight_searches (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  provider_request_id text,
  status text not null check (status in ('running','completed','failed')),
  offers_count int,
  error_code text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
create table if not exists public.flight_offers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  search_id uuid references public.flight_searches(id) on delete cascade,
  provider text not null,
  provider_offer_id text not null,
  offer jsonb not null,                                   -- normalized offer (5.6), no secrets
  total_amount numeric(14,2) not null,
  currency text not null,
  retrieved_at timestamptz not null,
  expires_at timestamptz,
  labels text[] not null default '{}',
  rank int,
  selected boolean not null default false,
  unique (session_id, provider, provider_offer_id)
);
create table if not exists public.booking_orders (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  approval_id uuid not null references public.concierge_approvals(id),
  provider text not null,
  idempotency_key text not null unique,                   -- one approval can never create two orders
  status text not null check (status in ('submitting','booking_pending_confirmation','booking_confirmed','booking_failed','booking_unknown','payment_required','cancelled')),
  provider_order_id text,
  booking_reference text,
  total_amount numeric(14,2),
  currency text,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['concierge_sessions','concierge_session_events','concierge_approvals','concierge_artifacts','flight_searches','flight_offers','booking_orders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "read own" on public.%I', t);
    execute format('create policy "read own" on public.%I for select using (auth.uid() = user_id)', t);
  end loop;
end $$;
