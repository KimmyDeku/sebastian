-- Security events and temporary lockouts (AI gateway). Run once in Supabase (SQL Editor). Safe to run again.
create table if not exists public.security_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  category text not null,
  severity text not null check (severity in ('medium','high','critical')),
  action text not null check (action in ('refused','supported','blocked','output_filtered')),
  route text,
  reasons text[] not null default '{}',
  excerpt text,                               -- short and redacted
  ip_hash text,
  emailed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists security_events_recent on public.security_events (created_at desc);
create index if not exists security_events_user on public.security_events (user_id, created_at desc);
create table if not exists public.security_blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null,
  reason text,
  created_at timestamptz not null default now()
);
alter table public.security_events enable row level security;  -- no policies: server only
alter table public.security_blocks enable row level security;
