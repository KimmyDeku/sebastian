-- Hotels for Booking sessions (CLAUDE.md 5.9). Run after 20261203000000_concierge.sql. Safe to run again.
create table if not exists public.hotel_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('duffel_stays','listing')),
  provider_ref text not null,
  hotel jsonb not null,                       -- normalised; prices only when a supplier returned them
  availability_checked boolean not null default false,
  total_amount numeric(14,2),
  currency text,
  rank int,
  selected boolean not null default false,
  retrieved_at timestamptz not null default now(),
  unique (session_id, source, provider_ref)
);
alter table public.hotel_results enable row level security;
drop policy if exists "read own" on public.hotel_results;
create policy "read own" on public.hotel_results for select using (auth.uid() = user_id);
