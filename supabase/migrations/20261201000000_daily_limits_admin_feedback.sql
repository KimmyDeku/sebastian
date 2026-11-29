-- Daily limits that reopen 24 hours after they're reached, the admin console, and user feedback.
-- Run once in Supabase (SQL Editor), after 20261125000000_paywall.sql. Safe to run again.

-- 1. Free limits: per day, counted from the moment the limit is reached ("rolling24").
alter table public.feature_limits drop constraint if exists feature_limits_period_check;
alter table public.feature_limits add constraint feature_limits_period_check check (period in ('day','month','conversation','rolling24'));
update public.feature_limits set period = 'rolling24', free_quota = v.q, premium_quota = v.p, updated_at = now()
from (values ('recipes',3,null::int),('booking',3,null),('travel',2,null),('discover',5,null),('finance',3,null),('fashion',3,null),('chat',25,500)) as v(f,q,p)
where feature_limits.feature = v.f;

alter table public.feature_usage add column if not exists locked_until timestamptz;

-- Uses `qty` of a feature. For rolling24 limits, the use that reaches the limit is allowed and starts a
-- 24-hour lock; when the lock has passed, the count starts again. The row lock (FOR UPDATE) means
-- simultaneous requests are handled one at a time, so they can't get past the limit.
drop function if exists public.consume_feature(uuid, text, text, int, int);
create function public.consume_feature(p_user uuid, p_feature text, p_period text, p_limit int, p_qty int default 1)
returns table (allowed boolean, used int, locked_until timestamptz) language plpgsql security definer set search_path = public as $$
declare v_used int; v_lock timestamptz;
begin
  insert into public.feature_usage (user_id, feature, period_key, used) values (p_user, p_feature, p_period, 0) on conflict do nothing;
  select u.used, u.locked_until into v_used, v_lock from public.feature_usage u where u.user_id = p_user and u.feature = p_feature and u.period_key = p_period for update;
  if v_lock is not null and v_lock <= now() then v_used := 0; v_lock := null; end if;   -- 24 hours have passed: fresh allowance
  if v_lock is not null then
    update public.feature_usage set used = v_used where user_id = p_user and feature = p_feature and period_key = p_period;
    return query select false, v_used, v_lock; return;
  end if;
  if p_limit is not null and v_used + p_qty > p_limit then
    if p_period = 'rolling' then v_lock := now() + interval '24 hours'; end if;
    update public.feature_usage set used = v_used, locked_until = v_lock, updated_at = now() where user_id = p_user and feature = p_feature and period_key = p_period;
    return query select false, v_used, v_lock; return;
  end if;
  v_used := v_used + p_qty;
  if p_period = 'rolling' and p_limit is not null and v_used >= p_limit then v_lock := now() + interval '24 hours'; end if;
  update public.feature_usage set used = v_used, locked_until = v_lock, updated_at = now() where user_id = p_user and feature = p_feature and period_key = p_period;
  return query select true, v_used, v_lock;
end $$;
-- Gives a use back when the work failed (and lifts a lock that use had started).
create or replace function public.release_feature(p_user uuid, p_feature text, p_period text, p_qty int default 1)
returns void language sql security definer set search_path = public as $$
  update public.feature_usage set used = greatest(0, used - p_qty), locked_until = null, updated_at = now() where user_id = p_user and feature = p_feature and period_key = p_period;
$$;
revoke all on function public.consume_feature(uuid, text, text, int, int) from public, anon, authenticated;
revoke all on function public.release_feature(uuid, text, text, int) from public, anon, authenticated;

-- 2. Admin console: sign-in attempts (for lockout) and a log of admin actions.
create table if not exists public.admin_login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  success boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_login_attempts_ip on public.admin_login_attempts (ip_hash, created_at desc);
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  action text not null,
  target text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_login_attempts enable row level security;   -- no policies: server only
alter table public.admin_audit enable row level security;

-- 3. User feedback.
create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  rating int not null check (rating between 1 and 5),
  liked text, disliked text, helped text, not_helped text, improve text,
  page text,
  created_at timestamptz not null default now()
);
create index if not exists user_feedback_created on public.user_feedback (created_at desc);
alter table public.user_feedback enable row level security;
drop policy if exists "read own" on public.user_feedback;
create policy "read own" on public.user_feedback for select using (auth.uid() = user_id);
