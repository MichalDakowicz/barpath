-- Deleting the last set of a finished workout (History: delete a set or a whole day) used to
-- leave an empty workout behind, which still counted as "done" when scheduling the next session.
-- The workout goes with its last set. One still in progress is kept.

create function public.drop_empty_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.workout w
  where w.id = old.workout_id
    and w.ended_at is not null
    and not exists (select 1 from public.workout_set s where s.workout_id = w.id);
  return null;
end;
$$;

create trigger workout_set_drop_empty_workout
  after delete on public.workout_set
  for each row
  when (old.workout_id is not null)
  execute function public.drop_empty_workout();
