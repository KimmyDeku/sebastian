-- Sebastian's live browser sessions. Run once in Supabase (SQL Editor), after 20261203000000_concierge.sql.
-- Safe to run again.

-- 1. Sessions can now be live browser tasks.
alter table public.concierge_sessions drop constraint if exists concierge_sessions_service_type_check;
alter table public.concierge_sessions add constraint concierge_sessions_service_type_check check (service_type in ('booking','discover','scheduling','browse'));

-- 2. The latest picture of the browser for each session (only the latest is kept).
create table if not exists public.concierge_frames (
  session_id uuid primary key references public.concierge_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  image text not null,                          -- JPEG, base64
  url text,
  updated_at timestamptz not null default now()
);
alter table public.concierge_frames enable row level security;
drop policy if exists "read own" on public.concierge_frames;
create policy "read own" on public.concierge_frames for select using (auth.uid() = user_id);

-- 3. A free allowance for live sessions (they use a real browser, so they cost more to run).
do $$ begin
  if to_regclass('public.feature_limits') is not null then
    insert into public.feature_limits (feature, label, free_quota, premium_quota, period)
    values ('sessions', 'Live sessions', 2, 40, 'rolling24')
    on conflict (feature) do nothing;
  end if;
end $$;
