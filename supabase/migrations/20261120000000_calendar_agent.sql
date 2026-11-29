-- Sebastian Calendar Agent (CLAUDE.md sections 5, 10, 12, 17).
-- Run once in Supabase (SQL Editor). Users can read their own rows; only Sebastian's server writes.

create table if not exists public.calendar_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'google' check (provider in ('google')),
  provider_account_id text,
  connection_status text not null default 'connected' check (connection_status in ('connected','syncing','synced','sync_delayed','sync_failed','reauthorization_required','disconnected')),
  oauth_scopes text[] not null default '{}',
  encrypted_access_token text,          -- AES-256-GCM, never sent to the browser or the AI
  encrypted_refresh_token text,
  token_expiry timestamptz,
  last_successful_sync_at timestamptz,
  last_sync_attempt_at timestamptz,
  sync_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, provider_account_id)
);

create table if not exists public.connected_calendars (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.calendar_connections(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_calendar_id text not null,
  calendar_name text not null,
  calendar_timezone text,
  access_role text,                     -- owner | writer | reader | freeBusyReader
  is_primary boolean not null default false,
  is_selected_for_sync boolean not null default false,
  sync_direction text not null default 'read' check (sync_direction in ('read','read_write')),
  availability_only boolean not null default false,
  sync_enabled boolean not null default true,
  allow_delete boolean not null default false,   -- deleting external events: off unless explicitly allowed
  provider_sync_token text,             -- reserved; this version syncs by "changed since" (see docs)
  last_synced_at timestamptz,
  unique (user_id, connection_id, provider_calendar_id)
);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'other' check (category in ('work','personal','break','event','other')),
  event_type text not null default 'appointment',
  start_at timestamptz not null,
  end_at timestamptz not null,
  timezone text not null default 'UTC',
  all_day boolean not null default false,
  status text not null default 'confirmed' check (status in ('confirmed','tentative','cancelled')),
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  flexibility text not null default 'fixed' check (flexibility in ('fixed','flexible','highly_flexible')),
  location text,
  meeting_url text,
  attendees jsonb not null default '[]'::jsonb,
  owner_source text not null default 'sebastian' check (owner_source in ('sebastian','google','other')),
  source_calendar_id uuid references public.connected_calendars(id) on delete set null,
  provider text,
  provider_calendar_id text,
  provider_event_id text,
  provider_etag text,
  provider_updated_at timestamptz,
  organizer_self boolean,
  sync_status text not null default 'local' check (sync_status in ('local','pending','synced','conflict','failed')),
  visibility text not null default 'default',
  reminder_rules jsonb not null default '[]'::jsonb,
  recurrence_rule text,
  recurring_event_id text,
  parent_event_id uuid references public.calendar_events(id) on delete set null,
  travel_buffer_before_minutes int not null default 0,
  travel_buffer_after_minutes int not null default 0,
  estimated_duration_minutes int,
  deadline_at timestamptz,
  user_locked boolean not null default false,
  auto_reschedule_allowed boolean not null default false,
  requires_approval boolean not null default false,
  auto_moves int not null default 0,
  version int not null default 1,       -- optimistic concurrency
  created_by text not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,               -- tombstone: history is never hard-deleted by sync
  check (end_at >= start_at)
);
-- One visible copy per provider event (CLAUDE.md 5.4). A full (not partial) unique index, so sync can
-- "insert or update" on it; rows without a provider id never clash, because NULLs are distinct.
drop index if exists public.calendar_events_provider_ref;
create unique index calendar_events_provider_ref on public.calendar_events (user_id, provider, provider_calendar_id, provider_event_id);
create index if not exists calendar_events_range on public.calendar_events (user_id, start_at, end_at) where deleted_at is null;

create table if not exists public.calendar_findings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  finding_key text not null,            -- stable key for deduplication (8.6)
  finding_type text not null,
  severity text not null check (severity in ('low','medium','high','critical')),
  event_ids uuid[] not null default '{}',
  explanation text not null,
  suggestions jsonb not null default '[]'::jsonb,
  autonomous_allowed boolean not null default false,
  status text not null default 'open' check (status in ('open','dismissed','resolved','awaiting_approval')),
  notified_at timestamptz,
  detected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, finding_key)
);

create table if not exists public.calendar_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  finding_id uuid references public.calendar_findings(id) on delete set null,
  event_version int not null,           -- approval is invalid if the event changed since (12.3)
  current_start timestamptz not null,
  current_end timestamptz not null,
  proposed_start timestamptz not null,
  proposed_end timestamptz not null,
  reason text not null,
  resolves jsonb not null default '[]'::jsonb,
  updates_google boolean not null default false,
  status text not null default 'awaiting_approval' check (status in ('awaiting_approval','approved','rejected','expired','executed','failed')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.scheduling_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'Africa/Harare',
  working_days int[] not null default '{1,2,3,4,5}',
  work_start text not null default '08:00',
  work_end text not null default '17:00',
  lunch_start text default '12:30',
  lunch_end text default '13:30',
  min_break_minutes int not null default 10,
  default_duration_minutes int not null default 60,
  default_buffer_minutes int not null default 0,
  max_consecutive_meeting_minutes int not null default 180,
  overload_minutes_per_day int not null default 480,
  autonomy_level int not null default 1 check (autonomy_level between 0 and 3),
  max_auto_moves_per_event int not null default 2,
  min_notice_minutes int not null default 120,
  protected_event_types text[] not null default '{break,focus_block}',
  quiet_start text default '21:00',
  quiet_end text default '07:00',
  reminder_defaults int[] not null default '{30}',
  updated_at timestamptz not null default now()
);

create table if not exists public.calendar_audit (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  operation text not null,
  event_id uuid,
  calendar_ref text,
  previous jsonb,
  next jsonb,
  reason text,
  decision text,                        -- autonomous | approved | user | denied
  approval_id uuid,
  provider_status text,
  verification text,                    -- verified | failed | not_applicable
  correlation_id text,
  created_at timestamptz not null default now()
);
create index if not exists calendar_audit_user on public.calendar_audit (user_id, created_at desc);

-- Row-level security: read your own; no direct writes from browsers (the server uses the service role).
do $$ declare t text; begin
  foreach t in array array['calendar_connections','connected_calendars','calendar_events','calendar_findings','calendar_proposals','scheduling_preferences','calendar_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "read own" on public.%I', t);
    execute format('create policy "read own" on public.%I for select using (auth.uid() = user_id)', t);
  end loop;
end $$;
-- Tokens never leave the server, even to their owner.
revoke select on public.calendar_connections from anon, authenticated;
grant select (id, user_id, provider, provider_account_id, connection_status, oauth_scopes, last_successful_sync_at, last_sync_attempt_at, sync_error_code, created_at, updated_at) on public.calendar_connections to authenticated;
