create table public.plan_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid references public.plan (id) on delete set null,
  action text not null check (action in ('created', 'replaced', 'activated', 'deactivated')),
  before jsonb,
  after jsonb not null,
  created_at timestamptz not null default now()
);

create index plan_audit_user_time_idx on public.plan_audit (user_id, created_at desc);
create index plan_audit_plan_idx on public.plan_audit (plan_id) where plan_id is not null;
alter table public.plan_audit enable row level security;

create policy plan_audit_select on public.plan_audit
  for select to authenticated using ((select auth.uid()) = user_id);
create policy plan_audit_insert on public.plan_audit
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and (plan_id is null or exists (select 1 from public.plan p where p.id = plan_audit.plan_id))
  );

revoke all on public.plan_audit from public, anon, authenticated;
grant select, insert on public.plan_audit to authenticated;

-- Move whole-plan snapshots already written by MCP out of the Coach undo feed.
with moved as (
  delete from public.change_log
  where kind = 'plan'
    and summary like any (array['Via MCP: Created %', 'Via MCP: Replaced %', 'Via MCP: Activated %', 'Via MCP: Deactivated %'])
    and after ?& array['id', 'user_id', 'sessions']
  returning id, user_id, plan_id, lower(split_part(summary, ' ', 3)) as action, before, after, created_at
)
insert into public.plan_audit (id, user_id, plan_id, action, before, after, created_at)
select id, user_id, plan_id, action, before, after, created_at from moved;

create or replace function public.apply_mcp_plan(p_plan_id uuid, p_plan jsonb, p_activate boolean)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_before public.plan;
  v_after public.plan;
  v_previous_active public.plan;
  v_deactivated public.plan;
  v_active boolean;
  v_blocks jsonb;
  v_cycle_start timestamptz;
  v_sessions jsonb;
  v_action text;
  v_missing int;
  v_avoided text[];
  v_new_session_warnings text[];
  v_warnings text[] := '{}';
begin
  if v_user is null then
    raise exception 'Sign in to change a plan';
  end if;
  if p_plan_id is null and p_plan is null then
    raise exception 'A plan is required';
  end if;

  if p_plan is not null then
    with ids as (
      select distinct e.value->>'exerciseId' as id
      from jsonb_array_elements(p_plan->'sessions') s
      cross join lateral jsonb_array_elements(s.value->'exercises') e
    )
    select count(*) filter (where e.id is null), array_agg(ids.id order by ids.id) filter (where p.pref = 'avoid')
    into v_missing, v_avoided
    from ids
    left join public.exercise e on e.id = ids.id
    left join public.exercise_pref p on p.id = ids.id and p.user_id = v_user;

    if v_missing > 0 then
      raise sqlstate 'BP001' using message = 'Unknown exercise IDs. Use search_exercises to find valid IDs.';
    end if;
    if v_avoided is not null then
      if p_plan->'allow_avoided' is distinct from 'true'::jsonb then
        raise sqlstate 'BP002' using message = 'The lifter marked these exercises as avoid: ' || array_to_string(v_avoided, ', ') || '.';
      end if;
      v_warnings := array_append(v_warnings, 'Included exercises marked avoid: ' || array_to_string(v_avoided, ', ') || '.');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('barpath:mcp-plan:' || v_user::text, 0));
  if p_plan_id is not null then
    select * into v_before from public.plan where id = p_plan_id and user_id = v_user for update;
    if not found then
      raise no_data_found using message = 'Plan not found';
    end if;
  end if;

  if p_plan is not null then
    -- Assign a previous ID only when the name identifies one old session and one ID-less input.
    with incoming as (
      select value as session, ord, value->>'id' as id,
             lower(regexp_replace(value->>'name', '^[[:space:]]+|[[:space:]]+$', '', 'g')) as name
      from jsonb_array_elements(p_plan->'sessions') with ordinality as s(value, ord)
    ), previous as (
      select lower(regexp_replace(value->>'name', '^[[:space:]]+|[[:space:]]+$', '', 'g')) as name,
             min(value->>'id') as id
      from jsonb_array_elements(v_before.sessions)
      group by 1 having count(*) = 1
    ), matched as (
      select i.*, case when i.id is null
        and (select count(*) from incoming other where other.name = i.name and other.id is null) = 1
        and not exists (select 1 from incoming other where other.id = p.id)
        then p.id end as previous_id
      from incoming i left join previous p on p.name = i.name
    ), resolved as (
      select *, coalesce(id, previous_id, gen_random_uuid()::text) as session_id from matched
    )
    select jsonb_agg(session || jsonb_build_object('id', session_id) order by ord),
           coalesce(array_agg(format('Session %s (%L) received a new ID: %s.', ord, session->>'name', session_id) order by ord)
             filter (where p_plan_id is not null and id is null and previous_id is null), '{}')
    into v_sessions, v_new_session_warnings
    from resolved;
    v_warnings := v_warnings || v_new_session_warnings;
  end if;

  v_active := case when p_plan is null then true else coalesce(p_activate, v_before.active, false) end;
  if v_active then
    for v_previous_active in
      select * from public.plan where user_id = v_user and active and id is distinct from p_plan_id for update
    loop
      update public.plan set active = false where id = v_previous_active.id returning * into v_deactivated;
      insert into public.plan_audit (plan_id, action, before, after)
      values (v_deactivated.id, 'deactivated', to_jsonb(v_previous_active), to_jsonb(v_deactivated));
    end loop;
  end if;

  if p_plan is null then
    update public.plan set active = true where id = p_plan_id returning * into v_after;
    v_action := 'activated';
  else
    v_blocks := coalesce(p_plan->'blocks', v_before.blocks, '[]'::jsonb);
    v_cycle_start := case
      when v_blocks = '[]'::jsonb then null
      when p_plan->>'cycle_start' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (p_plan->>'cycle_start')::date::timestamp at time zone 'UTC'
      when p_plan ? 'cycle_start' then (p_plan->>'cycle_start')::timestamptz
      when v_before.blocks is null or v_before.blocks = '[]'::jsonb then now()
      else v_before.cycle_start
    end;
    if p_plan_id is null then
      insert into public.plan (name, training_days, sessions, blocks, cycle_start, active)
      values (p_plan->>'name', array(select jsonb_array_elements_text(p_plan->'training_days')::smallint),
        v_sessions, v_blocks, v_cycle_start, v_active)
      returning * into v_after;
      v_action := 'created';
    else
      update public.plan
      set name = p_plan->>'name', training_days = array(select jsonb_array_elements_text(p_plan->'training_days')::smallint),
          sessions = v_sessions, blocks = v_blocks, cycle_start = v_cycle_start, active = v_active
      where id = p_plan_id returning * into v_after;
      v_action := 'replaced';
    end if;
  end if;

  insert into public.plan_audit (plan_id, action, before, after)
  values (v_after.id, v_action, case when p_plan_id is not null then to_jsonb(v_before) end, to_jsonb(v_after));
  return jsonb_build_object('plan', to_jsonb(v_after) - 'user_id' - 'created_at', 'warnings', v_warnings);
end;
$$;
