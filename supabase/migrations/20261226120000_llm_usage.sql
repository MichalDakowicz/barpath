-- What the coach on Claude costs: tokens and price of every turn, and each lifter's monthly limit.
-- Only the Edge Functions write usage. The lifter reads their month and sets their limit through the
-- functions below. No message, tool result or key is stored here.
-- Only adds: the functions deployed before it do not use any of this, so going back to them needs no
-- change here. To remove it all, drop the three functions and then the two tables.

create table public.llm_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  turn_id uuid not null,
  model text not null check (length(model) between 1 and 100),
  input_tokens bigint not null check (input_tokens >= 0),
  cache_write_tokens bigint not null check (cache_write_tokens >= 0),
  cache_read_tokens bigint not null check (cache_read_tokens >= 0),
  output_tokens bigint not null check (output_tokens >= 0),
  -- Millionths of a US dollar.
  cost_micros bigint not null check (cost_micros >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id, turn_id, model)
);
create index llm_usage_user_month on public.llm_usage (user_id, created_at);

create table public.llm_limit (
  user_id uuid primary key references auth.users (id) on delete cascade,
  monthly_micros bigint not null check (monthly_micros > 0)
);

-- RLS on with no policy at all, as for llm_credential: nothing is visible or writable through the API.
alter table public.llm_usage enable row level security;
alter table public.llm_limit enable row level security;
revoke all on public.llm_usage, public.llm_limit from anon, authenticated;

-- A turn makes several requests to a model; they add up in one row.
create function public.add_llm_usage(p_user uuid, p_turn uuid, p_model text, p_input bigint, p_cache_write bigint, p_cache_read bigint, p_output bigint, p_cost_micros bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.llm_usage as u (user_id, turn_id, model, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_micros)
  values (p_user, p_turn, p_model, p_input, p_cache_write, p_cache_read, p_output, p_cost_micros)
  on conflict (user_id, turn_id, model) do update
    set input_tokens = u.input_tokens + excluded.input_tokens,
        cache_write_tokens = u.cache_write_tokens + excluded.cache_write_tokens,
        cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
        output_tokens = u.output_tokens + excluded.output_tokens,
        cost_micros = u.cost_micros + excluded.cost_micros;
$$;

revoke all on function public.add_llm_usage(uuid, uuid, text, bigint, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.add_llm_usage(uuid, uuid, text, bigint, bigint, bigint, bigint, bigint) to service_role;

-- This calendar month (UTC), with a limit of $50 until the lifter sets one:
-- { cost_micros, limit_micros, models: [{ model, cost_micros }] }, dearest first.
create function public.my_llm_usage()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with month as (
    select u.model, sum(u.cost_micros)::bigint as cost
    from public.llm_usage u
    where u.user_id = (select auth.uid())
      and u.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    group by u.model
  )
  select jsonb_build_object(
    'cost_micros', coalesce(sum(m.cost), 0)::bigint,
    'limit_micros', coalesce((select l.monthly_micros from public.llm_limit l where l.user_id = (select auth.uid())), 50000000),
    'models', coalesce(jsonb_agg(jsonb_build_object('model', m.model, 'cost_micros', m.cost) order by m.cost desc, m.model), '[]'::jsonb)
  )
  from month m;
$$;

revoke all on function public.my_llm_usage() from public, anon;
grant execute on function public.my_llm_usage() to authenticated;

-- Sets the monthly limit in US dollars, 1 to 1000, cents allowed.
create function public.set_llm_limit(p_monthly_usd numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- NaN sorts above every number, so the range refuses it too.
  if p_monthly_usd is null or p_monthly_usd not between 1 and 1000 then
    raise exception 'the limit must be 1 to 1000 dollars' using errcode = '22023';
  end if;
  insert into public.llm_limit (user_id, monthly_micros)
  values ((select auth.uid()), round(p_monthly_usd * 1000000))
  on conflict (user_id) do update set monthly_micros = excluded.monthly_micros;
end;
$$;

revoke all on function public.set_llm_limit(numeric) from public, anon;
grant execute on function public.set_llm_limit(numeric) to authenticated;
