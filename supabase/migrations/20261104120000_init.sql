-- Barpath initial schema: profiles, exercise catalog, logged sets.
-- Every user-owned table carries user_id and is locked to (select auth.uid()) by RLS.

create type public.goal_mode as enum ('strength', 'hypertrophy', 'hybrid');
create type public.coach_tone as enum ('buddy', 'professional');

-- ---------- profile ----------

create table public.profile (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  goal public.goal_mode not null default 'hybrid',
  tone public.coach_tone not null default 'buddy',
  units text not null default 'kg' check (units in ('kg', 'lb')),
  bar_kg numeric(5, 2) not null default 20 check (bar_kg >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profile enable row level security;

create policy profile_select on public.profile
  for select to authenticated using ((select auth.uid()) = id);
create policy profile_update on public.profile
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Create the profile row on sign-up, seeded from the Google name.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profile (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'));
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profile_touch before update on public.profile
  for each row execute function public.touch_updated_at();

-- ---------- exercise catalog ----------

-- Global rows have owner_id null (seeded, later from free-exercise-db); users can add their own.
create table public.exercise (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]*$'),
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null,
  short_name text not null,
  primary_muscles text[] not null default '{}',
  equipment text,
  movement_pattern text,
  is_compound boolean not null default false,
  accent text not null default 'orange' check (accent in ('red', 'blue', 'yellow', 'green', 'orange', 'pink')),
  created_at timestamptz not null default now()
);

create index exercise_owner_idx on public.exercise (owner_id) where owner_id is not null;

alter table public.exercise enable row level security;

create policy exercise_select on public.exercise
  for select to authenticated using (owner_id is null or owner_id = (select auth.uid()));
create policy exercise_insert on public.exercise
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy exercise_update on public.exercise
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy exercise_delete on public.exercise
  for delete to authenticated using (owner_id = (select auth.uid()));

insert into public.exercise (id, name, short_name, primary_muscles, equipment, movement_pattern, is_compound, accent) values
  ('squat', 'Back squat', 'squat', '{quadriceps,glutes}', 'barbell', 'squat', true, 'red'),
  ('bench', 'Bench press', 'bench', '{chest,triceps}', 'barbell', 'horizontal_push', true, 'blue'),
  ('deadlift', 'Deadlift', 'deadlift', '{hamstrings,glutes,lower_back}', 'barbell', 'hinge', true, 'yellow'),
  ('ohp', 'Overhead press', 'press', '{shoulders,triceps}', 'barbell', 'vertical_push', true, 'green'),
  ('row', 'Barbell row', 'row', '{lats,middle_back}', 'barbell', 'horizontal_pull', true, 'orange'),
  ('pullup', 'Weighted pull-up', 'pull-ups', '{lats,biceps}', 'body_only', 'vertical_pull', true, 'pink');

-- ---------- logged sets ----------

-- Client generates the uuid, so offline sets upsert idempotently when they sync.
create table public.workout_set (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id text not null references public.exercise (id),
  weight numeric(6, 2) not null check (weight >= 0),
  reps smallint not null check (reps between 1 and 100),
  rpe numeric(3, 1) check (rpe between 1 and 10),
  performed_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Covers RLS filter + per-exercise history in time order.
create index workout_set_user_exercise_time_idx on public.workout_set (user_id, exercise_id, performed_at);
create index workout_set_user_time_idx on public.workout_set (user_id, performed_at);
create index workout_set_exercise_idx on public.workout_set (exercise_id);

alter table public.workout_set enable row level security;

create policy workout_set_select on public.workout_set
  for select to authenticated using ((select auth.uid()) = user_id);
create policy workout_set_insert on public.workout_set
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy workout_set_update on public.workout_set
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy workout_set_delete on public.workout_set
  for delete to authenticated using ((select auth.uid()) = user_id);

-- No anonymous access to anything.
revoke all on public.profile, public.exercise, public.workout_set from anon;
