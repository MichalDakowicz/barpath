-- Health metrics read from the lifter's watch (Health Connect on Android): one row per user, day,
-- kind and source device. Units: hrv_rmssd and hrv_sdnn in ms, sleep_* and exercise_min in minutes,
-- rhr in bpm, steps as a count, stress unitless. `day` is the local calendar day the value belongs
-- to (sleep goes to the day the lifter woke up). `source` is the Health Connect data origin (the app
-- package, e.g. com.mi.health) and `device` the manufacturer and model when the record has them;
-- different sources are never merged, so a re-read upserts the same row. hrv_sdnn and stress are
-- reserved for iOS and later check-ins; nothing writes them yet. Cascades from auth.users, so
-- account deletion already covers it.

create table public.metric_sample (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('hrv_rmssd', 'hrv_sdnn', 'sleep_min', 'sleep_deep_min', 'sleep_rem_min', 'rhr', 'steps', 'exercise_min', 'stress')),
  value double precision not null,
  source text not null,
  device text not null default '',
  updated_at timestamptz not null default now(),
  unique (owner, kind, source, device, day)
);

create index metric_sample_owner_day_idx on public.metric_sample (owner, day);

alter table public.metric_sample enable row level security;

create policy metric_sample_select on public.metric_sample
  for select to authenticated using ((select auth.uid()) = owner);
create policy metric_sample_insert on public.metric_sample
  for insert to authenticated with check ((select auth.uid()) = owner);
create policy metric_sample_update on public.metric_sample
  for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
create policy metric_sample_delete on public.metric_sample
  for delete to authenticated using ((select auth.uid()) = owner);

create trigger metric_sample_touch before update on public.metric_sample
  for each row execute function public.touch_updated_at();

revoke all on public.metric_sample from anon;
grant select, insert, update, delete on public.metric_sample to authenticated;
