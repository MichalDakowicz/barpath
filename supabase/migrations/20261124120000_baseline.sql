-- Derived from metric_sample and rebuilt after imports. Baselines are omitted from backups.
create table public.baseline (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,
  -- The resting HR slot can use either recorded or sleep-derived readings.
  metric_kind text not null,
  source text not null,
  mean double precision not null,
  sd double precision not null check (sd >= 0),
  n smallint not null check (n between 7 and 28),
  window_end date not null,
  computed_at timestamptz not null default now(),
  primary key (owner, kind),
  check ((kind = 'rhr' and metric_kind in ('rhr', 'rhr_sleep'))
    or (kind in ('hrv_rmssd', 'sleep_min') and kind = metric_kind))
);

alter table public.baseline enable row level security;
create policy baseline_select on public.baseline
  for select to authenticated using ((select auth.uid()) = owner);

revoke all on public.baseline from public, anon, authenticated, service_role;
grant select on public.baseline to authenticated, service_role;

create schema if not exists barpath_private;
revoke all on schema barpath_private from public, anon, authenticated, service_role;

create function barpath_private.refresh_baseline(p_owner uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
begin
  -- Serialize the nightly and phone refresh for this owner, also keeping a concurrent
  -- account deletion from racing the insert. The subsequent query sees fresh samples.
  perform 1 from auth.users where id = p_owner for no key update;
  if not found then return; end if;

  with daily as (
    -- One reading per source app and day. If devices overlap, use the latest day's update.
    select distinct on (m.kind, m.source, m.day) m.kind, m.source, m.day, m.value
    from public.metric_sample m
    where m.owner = p_owner and m.day >= today - 28 and m.day < today
      and m.kind in ('hrv_rmssd', 'rhr', 'rhr_sleep', 'sleep_min')
      and m.value > 0 and m.value < 'Infinity'::double precision
    order by m.kind, m.source, m.day, m.updated_at desc, m.device collate "C"
  ), stats as (
    select case when kind = 'rhr_sleep' then 'rhr' else kind end as kind,
      kind as metric_kind, source, avg(value) as mean, stddev_samp(value) as sd,
      count(*) as n, max(day) as last_day
    from daily
    group by kind, source
    having count(*) >= 7
  ), chosen as (
    select distinct on (kind) kind, metric_kind, source, mean, sd, n
    from stats
    order by kind, (metric_kind = 'rhr_sleep'), n desc, last_day desc, source collate "C"
  ), saved as (
    insert into public.baseline (owner, kind, metric_kind, source, mean, sd, n, window_end, computed_at)
    select p_owner, kind, metric_kind, source, mean, sd, n, today - 1, statement_timestamp()
    from chosen
    on conflict (owner, kind) do update set
      metric_kind = excluded.metric_kind, source = excluded.source, mean = excluded.mean,
      sd = excluded.sd, n = excluded.n, window_end = excluded.window_end,
      computed_at = excluded.computed_at
    returning kind
  )
  delete from public.baseline b
  where b.owner = p_owner and not exists (select 1 from saved where saved.kind = b.kind);
end;
$$;

revoke all on function barpath_private.refresh_baseline(uuid) from public, anon, authenticated, service_role;

create function public.refresh_baselines()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_id uuid;
begin
  for user_id in select id from auth.users order by id loop
    perform barpath_private.refresh_baseline(user_id);
  end loop;
end;
$$;

revoke all on function public.refresh_baselines() from public, anon, authenticated, service_role;
grant execute on function public.refresh_baselines() to postgres, service_role;

create function public.refresh_my_baseline()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_id uuid := auth.uid();
begin
  if user_id is null then
    raise exception 'Sign in to refresh your baseline' using errcode = '42501';
  end if;
  perform barpath_private.refresh_baseline(user_id);
end;
$$;

revoke all on function public.refresh_my_baseline() from public, anon, authenticated, service_role;
grant execute on function public.refresh_my_baseline() to authenticated;

select public.refresh_baselines();

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is unavailable; nightly baseline refresh is unscheduled';
    return;
  end if;

  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'barpath-refresh-baselines') then
    perform cron.unschedule('barpath-refresh-baselines');
  end if;
  perform cron.schedule('barpath-refresh-baselines', '30 3 * * *', 'select public.refresh_baselines()');
end;
$$;
