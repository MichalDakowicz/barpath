-- The user's plates, for plate math and warm-ups (until gyms and equipment get their own
-- tables), and per-exercise setup notes (seat height, grip, stance).

-- [{ "kg": num, "count": int }], count = plates owned for both sides together.
alter table public.profile
  add column plates jsonb not null default '[
    {"kg": 25, "count": 8}, {"kg": 20, "count": 2}, {"kg": 15, "count": 2}, {"kg": 10, "count": 2},
    {"kg": 5, "count": 2}, {"kg": 2.5, "count": 2}, {"kg": 1.25, "count": 2}
  ]' check (jsonb_typeof(plates) = 'array');

-- ---------- exercise_note ----------

-- One note per user and exercise; id is the exercise id, so offline edits on two devices
-- meet on the same row instead of colliding on a unique index.
create table public.exercise_note (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  note text not null check (char_length(note) between 1 and 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.exercise_note enable row level security;

create policy exercise_note_select on public.exercise_note
  for select to authenticated using ((select auth.uid()) = user_id);
create policy exercise_note_insert on public.exercise_note
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy exercise_note_update on public.exercise_note
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy exercise_note_delete on public.exercise_note
  for delete to authenticated using ((select auth.uid()) = user_id);

create trigger exercise_note_touch before update on public.exercise_note
  for each row execute function public.touch_updated_at();
