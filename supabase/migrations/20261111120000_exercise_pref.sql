-- How the lifter feels about an exercise: like, dislike or avoid (e.g. it hurts). Keyed by the
-- exercise id like exercise_note, so offline edits on two devices meet on the same row.

create table public.exercise_pref (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null references public.exercise (id) on delete cascade,
  pref text not null check (pref in ('like', 'dislike', 'avoid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.exercise_pref enable row level security;

create policy exercise_pref_select on public.exercise_pref
  for select to authenticated using ((select auth.uid()) = user_id);
create policy exercise_pref_insert on public.exercise_pref
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy exercise_pref_update on public.exercise_pref
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy exercise_pref_delete on public.exercise_pref
  for delete to authenticated using ((select auth.uid()) = user_id);

create trigger exercise_pref_touch before update on public.exercise_pref
  for each row execute function public.touch_updated_at();

revoke all on public.exercise_pref from anon;
