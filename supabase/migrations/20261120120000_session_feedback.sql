-- Post-workout feedback and per-muscle volume landmarks. Feedback is one row per muscle group
-- trained in a workout (pump, workload, and next-day soreness) plus one 'overall' row for how
-- the session went. Landmarks are the lifter's own MEV / MRV (weekly hard sets) per muscle; a
-- missing row means the defaults for their experience apply. Both cascade from auth.users, so
-- account deletion already covers them.

create table public.session_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid not null references public.workout (id) on delete cascade,
  muscle text not null,
  pump smallint check (pump between 0 and 2),
  workload smallint check (workload between 0 and 2),
  performance smallint check (performance between 0 and 2),
  soreness smallint check (soreness between 0 and 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workout_id, muscle)
);

create index session_feedback_user_created_idx on public.session_feedback (user_id, created_at);

alter table public.session_feedback enable row level security;

create policy session_feedback_select on public.session_feedback
  for select to authenticated using ((select auth.uid()) = user_id);
create policy session_feedback_insert on public.session_feedback
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy session_feedback_update on public.session_feedback
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy session_feedback_delete on public.session_feedback
  for delete to authenticated using ((select auth.uid()) = user_id);

create trigger session_feedback_touch before update on public.session_feedback
  for each row execute function public.touch_updated_at();

revoke all on public.session_feedback from anon;

create table public.landmark (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  muscle text not null,
  mev smallint check (mev between 0 and 40),
  mrv smallint check (mrv between 0 and 40),
  updated_at timestamptz not null default now(),
  primary key (user_id, muscle),
  check (mev is null or mrv is null or mev <= mrv)
);

alter table public.landmark enable row level security;

create policy landmark_select on public.landmark
  for select to authenticated using ((select auth.uid()) = user_id);
create policy landmark_insert on public.landmark
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy landmark_update on public.landmark
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy landmark_delete on public.landmark
  for delete to authenticated using ((select auth.uid()) = user_id);

create trigger landmark_touch before update on public.landmark
  for each row execute function public.touch_updated_at();

revoke all on public.landmark from anon;
