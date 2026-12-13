create or replace function public.refresh_my_baseline()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_id uuid := auth.uid();
begin
  if user_id is null then
    raise exception 'Sign in to refresh your baseline' using errcode = '42501';
  end if;

  -- Use the same lock as the nightly refresh so concurrent callers see its writes.
  perform 1 from auth.users where id = user_id for no key update;
  if not found then return; end if;

  if exists (
    select 1 from public.baseline
    where owner = user_id and computed_at > statement_timestamp() - interval '1 hour'
  ) then
    return;
  end if;

  perform barpath_private.refresh_baseline(user_id);
end;
$$;

comment on function public.refresh_my_baseline() is
  'Recomputes the caller''s baselines after a mobile Health upload when no baseline was computed in the past hour. Baselines are omitted from backups and also recomputed by the nightly job.';
