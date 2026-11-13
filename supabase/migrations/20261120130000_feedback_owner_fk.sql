-- A foreign key is checked without row level security, so a user could attach a feedback row to
-- another user's workout id. Tie the key to the owner too: the workout must be the same user's.

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.workout'::regclass and conname = 'workout_id_user_id_key') then
    alter table public.workout add constraint workout_id_user_id_key unique (id, user_id);
  end if;
end
$$;

alter table public.session_feedback drop constraint session_feedback_workout_id_fkey;

alter table public.session_feedback
  add constraint session_feedback_workout_owner_fkey
  foreign key (workout_id, user_id) references public.workout (id, user_id) on delete cascade;
