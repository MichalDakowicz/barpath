-- Connector tokens are shown once. Clients can list metadata and revoke their own tokens.
create table public.mcp_token (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  token_hash text not null unique,
  last4 text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index mcp_token_user_idx on public.mcp_token (user_id);
alter table public.mcp_token enable row level security;

create policy mcp_token_select on public.mcp_token
  for select to authenticated using ((select auth.uid()) = user_id);
create policy mcp_token_delete on public.mcp_token
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Table grants also grant access to every column, so revoke them before granting metadata.
revoke all on public.mcp_token from public, anon, authenticated, service_role;
grant select (id, user_id, label, last4, created_at, last_used_at), delete
  on public.mcp_token to authenticated;
grant select (id, user_id, token_hash, last_used_at), update (last_used_at)
  on public.mcp_token to service_role;

create function public.create_mcp_token(p_label text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_label text := btrim(p_label);
  v_token text;
begin
  if v_user is null then
    raise exception 'Sign in to create a connector token';
  end if;
  if v_label is null or char_length(v_label) not between 1 and 40 then
    raise exception 'Token label must be 1 to 40 characters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('barpath:mcp-token:' || v_user::text, 0));
  if (select count(*) from public.mcp_token where user_id = v_user) >= 5 then
    raise exception 'You can have at most 5 connector tokens. Revoke one before creating another.';
  end if;

  v_token := 'bp_' || translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into public.mcp_token (user_id, label, token_hash, last4)
  values (v_user, v_label, encode(extensions.digest(v_token, 'sha256'), 'hex'), right(v_token, 4));
  return v_token;
end;
$$;

revoke all on function public.create_mcp_token(text) from public, anon, authenticated, service_role;
grant execute on function public.create_mcp_token(text) to authenticated;

-- Plan changes and their audit records are one transaction under the lifter's RLS.
-- A null p_plan activates an existing plan. For replacements, omitted optional fields keep their values.
create function public.apply_mcp_plan(p_plan_id uuid, p_plan jsonb, p_activate boolean)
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
  v_summary text;
  v_missing int;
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
    select count(*) filter (where e.id is null),
           coalesce(array_agg('The lifter marked ' || ids.id || ' as avoid.' order by ids.id)
             filter (where p.pref = 'avoid'), '{}')
    into v_missing, v_warnings
    from ids
    left join public.exercise e on e.id = ids.id
    left join public.exercise_pref p on p.id = ids.id and p.user_id = v_user;

    if v_missing > 0 then
      raise sqlstate 'BP001' using message = 'Unknown exercise IDs. Use search_exercises to find valid IDs.';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('barpath:mcp-plan:' || v_user::text, 0));
  if p_plan_id is not null then
    select * into v_before from public.plan where id = p_plan_id and user_id = v_user for update;
    if not found then
      raise no_data_found using message = 'Plan not found';
    end if;
  end if;

  v_active := case when p_plan is null then true else coalesce(p_activate, v_before.active, false) end;
  if v_active then
    for v_previous_active in
      select * from public.plan where user_id = v_user and active and id is distinct from p_plan_id for update
    loop
      update public.plan set active = false where id = v_previous_active.id returning * into v_deactivated;
      insert into public.change_log (kind, status, plan_id, before, after, summary)
      values ('plan', 'applied', v_deactivated.id, to_jsonb(v_previous_active), to_jsonb(v_deactivated), 'Via MCP: Deactivated ' || v_deactivated.name);
    end loop;
  end if;

  if p_plan is null then
    update public.plan set active = true where id = p_plan_id returning * into v_after;
    v_summary := 'Activated ';
  else
    v_blocks := coalesce(p_plan->'blocks', v_before.blocks, '[]'::jsonb);
    v_cycle_start := case
      when v_blocks = '[]'::jsonb then null
      when p_plan ? 'cycle_start' then (p_plan->>'cycle_start')::timestamptz
      when v_before.blocks is null or v_before.blocks = '[]'::jsonb then now()
      else v_before.cycle_start
    end;
    if p_plan_id is null then
      insert into public.plan (name, training_days, sessions, blocks, cycle_start, active)
      values (p_plan->>'name', array(select jsonb_array_elements_text(p_plan->'training_days')::smallint),
        p_plan->'sessions', v_blocks, v_cycle_start, v_active)
      returning * into v_after;
      v_summary := 'Created ';
    else
      update public.plan
      set name = p_plan->>'name', training_days = array(select jsonb_array_elements_text(p_plan->'training_days')::smallint),
          sessions = p_plan->'sessions', blocks = v_blocks, cycle_start = v_cycle_start, active = v_active
      where id = p_plan_id returning * into v_after;
      v_summary := 'Replaced ';
    end if;
  end if;

  insert into public.change_log (kind, status, plan_id, before, after, summary)
  values ('plan', 'applied', v_after.id, case when p_plan_id is not null then to_jsonb(v_before) end,
    to_jsonb(v_after), 'Via MCP: ' || v_summary || v_after.name);
  return jsonb_build_object('plan', to_jsonb(v_after) - 'user_id' - 'created_at', 'warnings', v_warnings);
end;
$$;

revoke all on function public.apply_mcp_plan(uuid, jsonb, boolean) from public, anon, authenticated, service_role;
grant execute on function public.apply_mcp_plan(uuid, jsonb, boolean) to authenticated;
