-- Sebastian paywall: plans, free limits, entitlements, payments and usage (CLAUDE.md 20-23).
-- Run once in Supabase (SQL Editor). Prices, plans and limits are rows here: change them any time,
-- no deployment needed. Users can read their own records; only Sebastian's server writes.

create table if not exists public.billing_plans (
  id text primary key,
  name text not null,
  price numeric(10,2) not null check (price > 0),
  currency text not null default 'USD',
  period_days int,                           -- null = never expires
  features text[] not null default '{all}',
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.billing_plans (id, name, price, currency, period_days, features, sort)
values ('premium', 'Sebastian Premium', 20.00, 'USD', 30, '{all}', 1)
on conflict (id) do nothing;

-- Free allowance per feature. premium_quota null = unlimited for paying users.
create table if not exists public.feature_limits (
  feature text primary key,
  label text not null,
  free_quota int not null check (free_quota >= 0),
  premium_quota int,
  period text not null check (period in ('day','month','conversation')),
  updated_at timestamptz not null default now()
);
insert into public.feature_limits (feature, label, free_quota, premium_quota, period) values
  ('recipes',  'Recipes',            5,  null, 'month'),
  ('booking',  'Booking',            3,  null, 'month'),
  ('travel',   'Travel plans',       3,  null, 'month'),
  ('discover', 'Discover searches', 10,  null, 'month'),
  ('finance',  'Finance',            5,  null, 'month'),
  ('fashion',  'Fashion',            5,  null, 'month'),
  ('chat',     'Chat messages',     25,  500,  'day'),
  ('chat_conversation', 'Messages in one chat', 20, 200, 'conversation')
on conflict (feature) do nothing;

create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.billing_plans(id),
  status text not null default 'active' check (status in ('active','cancelled','refunded','expired','revoked')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,                   -- null = no expiry
  source text not null check (source in ('paynow','paypal','admin')),
  payment_id uuid,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists entitlements_user on public.entitlements (user_id, status, valid_until);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('paynow','paypal')),
  provider_ref text not null,
  ref text not null,
  plan_id text not null references public.billing_plans(id),
  amount numeric(10,2) not null,
  currency text not null,
  status text not null check (status in ('paid','refunded','disputed')),
  confirmed_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  unique (provider, provider_ref),           -- the same payment can never unlock twice
  unique (ref)
);

create table if not exists public.feature_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  period_key text not null,                  -- '2026-11' (month), '2026-11-25' (day) or a chat id
  used int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, feature, period_key)
);

-- Atomically uses `qty` of a feature if it stays within `p_limit` (null = unlimited).
-- Concurrent requests can't bypass the limit: the check and the increment are one statement.
create or replace function public.consume_feature(p_user uuid, p_feature text, p_period text, p_limit int, p_qty int default 1)
returns table (allowed boolean, used int) language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.feature_usage as u (user_id, feature, period_key, used)
  values (p_user, p_feature, p_period, p_qty)
  on conflict (user_id, feature, period_key) do update set used = u.used + p_qty, updated_at = now()
    where p_limit is null or u.used + p_qty <= p_limit
  returning u.used into v;
  if v is null or (p_limit is not null and v > p_limit) then
    if v is not null then update public.feature_usage set used = used - p_qty where user_id = p_user and feature = p_feature and period_key = p_period; end if;
    return query select false, coalesce((select f.used from public.feature_usage f where f.user_id = p_user and f.feature = p_feature and f.period_key = p_period), 0);
  else
    return query select true, v;
  end if;
end $$;
-- Gives usage back when the work failed (so users aren't charged for errors).
create or replace function public.release_feature(p_user uuid, p_feature text, p_period text, p_qty int default 1)
returns void language sql security definer set search_path = public as $$
  update public.feature_usage set used = greatest(0, used - p_qty), updated_at = now() where user_id = p_user and feature = p_feature and period_key = p_period;
$$;
revoke all on function public.consume_feature(uuid, text, text, int, int) from public, anon, authenticated;
revoke all on function public.release_feature(uuid, text, text, int) from public, anon, authenticated;

alter table public.billing_plans enable row level security;
alter table public.feature_limits enable row level security;
alter table public.entitlements enable row level security;
alter table public.payments enable row level security;
alter table public.feature_usage enable row level security;
drop policy if exists "anyone reads plans" on public.billing_plans;
create policy "anyone reads plans" on public.billing_plans for select using (active);
drop policy if exists "anyone reads limits" on public.feature_limits;
create policy "anyone reads limits" on public.feature_limits for select using (true);
do $$ declare t text; begin
  foreach t in array array['entitlements','payments','feature_usage'] loop
    execute format('drop policy if exists "read own" on public.%I', t);
    execute format('create policy "read own" on public.%I for select using (auth.uid() = user_id)', t);
  end loop;
end $$;
