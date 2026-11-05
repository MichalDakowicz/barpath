-- Account deletion: the signed-in user deletes themselves. Every table holding their data
-- references auth.users with on delete cascade (profile, own exercises, sets, plans, workouts,
-- notes, gyms, preferences; LLM keys will too), so one delete removes everything.

create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
