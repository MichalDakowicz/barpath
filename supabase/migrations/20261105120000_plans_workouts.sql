-- Hand-built plans and workouts (session grouping for logged sets).
-- A plan is one row: its sessions live in a jsonb array, so a plan saves and syncs as a unit.
-- sessions: [{ "id": text, "name": text, "exercises": [{ "exerciseId": text, "sets": [{ "reps": int, "weight"?: num, "rir"?: num }] }] }]

-- ---------- plan ----------

create table public.plan (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- ISO weekdays (1 = Monday). Empty: no fixed days, the sessions just loop.
  training_days smallint[] not null default '{}' check (training_days <@ '{1,2,3,4,5,6,7}'),
  active boolean not null default false,
  sessions jsonb not null default '[]' check (jsonb_typeof(sessions) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index plan_user_idx on public.plan (user_id);
-- At most one active plan per user.
create unique index plan_one_active_idx on public.plan (user_id) where active;

alter table public.plan enable row level security;

create policy plan_select on public.plan
  for select to authenticated using ((select auth.uid()) = user_id);
create policy plan_insert on public.plan
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy plan_update on public.plan
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy plan_delete on public.plan
  for delete to authenticated using ((select auth.uid()) = user_id);

create trigger plan_touch before update on public.plan
  for each row execute function public.touch_updated_at();

-- ---------- workout ----------

-- Client generates the uuid, like workout_set, so offline workouts upsert idempotently.
create table public.workout (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid references public.plan (id) on delete set null,
  -- The plan session's id inside plan.sessions; kept as text since sessions are jsonb.
  session_id text,
  name text not null check (char_length(name) between 1 and 80),
  started_at timestamptz not null,
  ended_at timestamptz check (ended_at >= started_at),
  created_at timestamptz not null default now()
);

create index workout_user_time_idx on public.workout (user_id, started_at);
create index workout_plan_idx on public.workout (plan_id) where plan_id is not null;

alter table public.workout enable row level security;

create policy workout_select on public.workout
  for select to authenticated using ((select auth.uid()) = user_id);
create policy workout_insert on public.workout
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy workout_update on public.workout
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy workout_delete on public.workout
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Sets logged outside a workout (and every set logged so far) keep workout_id null.
alter table public.workout_set add column workout_id uuid references public.workout (id) on delete cascade;
create index workout_set_workout_idx on public.workout_set (workout_id) where workout_id is not null;

revoke all on public.plan, public.workout from anon;
