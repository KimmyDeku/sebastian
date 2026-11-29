-- Daily active users for the admin console: one row per signed-in user per day, with their country.
-- The country comes from Vercel's x-vercel-ip-country header (no GPS, no precise location).
create table if not exists public.app_activity (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  country text,                              -- ISO 3166-1 alpha-2, e.g. 'ZW'
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  visits int not null default 1,
  primary key (user_id, day)
);
create index if not exists app_activity_day on public.app_activity (day);
alter table public.app_activity enable row level security;   -- no policies: server only

-- Records today's activity (idempotent per user and day).
create or replace function public.record_activity(p_user uuid, p_country text)
returns void language sql security definer set search_path = public as $$
  insert into public.app_activity (user_id, day, country) values (p_user, (now() at time zone 'utc')::date, nullif(upper(p_country), ''))
  on conflict (user_id, day) do update set last_seen_at = now(), visits = app_activity.visits + 1, country = coalesce(excluded.country, app_activity.country);
$$;
revoke all on function public.record_activity(uuid, text) from public, anon, authenticated;

-- Figures for the admin console.
create or replace function public.activity_summary(p_days int default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select generate_series((now() at time zone 'utc')::date - (p_days - 1), (now() at time zone 'utc')::date, interval '1 day')::date as day)
  select jsonb_build_object(
    'daily', (select jsonb_agg(jsonb_build_object('day', d.day, 'users', (select count(*) from public.app_activity a where a.day = d.day)) order by d.day) from d),
    'today', (select count(*) from public.app_activity where day = (now() at time zone 'utc')::date),
    'last7', (select count(distinct user_id) from public.app_activity where day > (now() at time zone 'utc')::date - 7),
    'last30', (select count(distinct user_id) from public.app_activity where day > (now() at time zone 'utc')::date - 30),
    'countries', (select coalesce(jsonb_agg(jsonb_build_object('country', c, 'users', n) order by n desc), '[]'::jsonb) from (
       select coalesce(country, '??') as c, count(distinct user_id) as n from public.app_activity where day > (now() at time zone 'utc')::date - p_days group by 1) x)
  );
$$;
revoke all on function public.activity_summary(int) from public, anon, authenticated;
