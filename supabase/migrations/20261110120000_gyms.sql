-- Gyms and their equipment. One row per gym; the equipment lives in `setup` jsonb
-- ({ bars, plates: [{kg, count}], dumbbells: {min, max, step} | null, stackStep, equipment[] })
-- so a gym syncs as one doc, like plans. The active gym's bar and plates replace
-- profile.bar_kg / profile.plates in the apps; those stay as the fallback.

create table public.gym (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  active boolean not null default false,
  template text not null check (template in ('commercial', 'home_barbell', 'dumbbells', 'calisthenics')),
  setup jsonb not null check (jsonb_typeof(setup) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index gym_user_idx on public.gym (user_id);
-- At most one active gym per user.
create unique index gym_one_active_idx on public.gym (user_id) where active;

alter table public.gym enable row level security;

create policy gym_select on public.gym for select to authenticated using (user_id = (select auth.uid()));
create policy gym_insert on public.gym for insert to authenticated with check (user_id = (select auth.uid()));
create policy gym_update on public.gym for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy gym_delete on public.gym for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.gym from anon;

-- Everyone who set up a bar and plates before gyms gets them as their first, active gym.
insert into public.gym (user_id, name, active, template, setup)
select
  p.id,
  'My gym',
  true,
  'commercial',
  jsonb_build_object(
    'bars', jsonb_build_array(p.bar_kg),
    'plates', p.plates,
    'dumbbells', jsonb_build_object('min', 2.5, 'max', 50, 'step', 2.5),
    'stackStep', 5,
    'equipment', '["rack", "bench", "pullup_bar", "dip_bars", "cables", "machines", "kettlebells", "bands"]'::jsonb
  )
from public.profile p;
