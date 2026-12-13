-- Morning check-in: how the lifter feels today, one row per user and local day. stress and fatigue
-- are 1 to 5 with 1 the good end (calm, fresh); soreness maps a muscle group (the MUSCLES list in
-- core) to 1 to 5 (1 = none) and holds only the muscles the lifter rated; sleep_h is the lifter's own
-- estimate of last night's sleep, asked only when the watch has none. `day` is the local calendar
-- day. Needs no watch. Cascades from auth.users, so account deletion already covers it.

create table public.checkin (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  stress smallint check (stress between 1 and 5),
  fatigue smallint check (fatigue between 1 and 5),
  soreness jsonb not null default '{}' check (
    jsonb_typeof(soreness) = 'object'
    and (soreness - array['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'traps', 'forearms']) = '{}'::jsonb
    and not jsonb_path_exists(soreness, '$.* ? (@.type() != "number" || @ < 1 || @ > 5 || @.floor() != @)')
  ),
  sleep_h numeric(3, 1) check (sleep_h between 0 and 14),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, day)
);

alter table public.checkin enable row level security;

create policy checkin_select on public.checkin
  for select to authenticated using ((select auth.uid()) = owner);
create policy checkin_insert on public.checkin
  for insert to authenticated with check ((select auth.uid()) = owner);
create policy checkin_update on public.checkin
  for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
create policy checkin_delete on public.checkin
  for delete to authenticated using ((select auth.uid()) = owner);

create trigger checkin_touch before update on public.checkin
  for each row execute function public.touch_updated_at();

revoke all on public.checkin from anon;
grant select, insert, update, delete on public.checkin to authenticated;
