-- Bring-your-own-key LLM credentials. The key is encrypted by the llm-key Edge Function
-- (AES-GCM, secret kept in the function's env, never in the database), so a database dump alone
-- cannot read it. Clients can neither read the table nor write it: there are no policies, direct
-- table access is revoked, and set_llm_key is for service_role only (the Edge Function checks the
-- user's JWT and the base URL first). Clients see only the non-secret columns through my_llm_keys.

create table public.llm_credential (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider ~ '^[a-z0-9_-]{1,32}$'),
  base_url text not null check (base_url ~ '^https://' and length(base_url) <= 300),
  model text not null check (length(model) between 1 and 100),
  key_cipher text not null check (length(key_cipher) <= 4096),
  key_last4 text not null check (length(key_last4) <= 4),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

-- RLS on with no policy at all: nothing is visible or writable through the API.
alter table public.llm_credential enable row level security;
revoke all on public.llm_credential from anon, authenticated;

create function public.set_llm_key(
  p_user uuid,
  p_provider text,
  p_base_url text,
  p_model text,
  p_cipher text,
  p_last4 text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.llm_credential (user_id, provider, base_url, model, key_cipher, key_last4)
  values (p_user, p_provider, p_base_url, p_model, p_cipher, p_last4)
  on conflict (user_id, provider) do update
    set base_url = excluded.base_url,
        model = excluded.model,
        key_cipher = excluded.key_cipher,
        key_last4 = excluded.key_last4,
        updated_at = now();
$$;

revoke all on function public.set_llm_key(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.set_llm_key(uuid, text, text, text, text, text) to service_role;

-- What the apps may know about their own keys: which provider, model and the last 4 characters.
create function public.my_llm_keys()
returns table (provider text, base_url text, model text, key_last4 text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.provider, c.base_url, c.model, c.key_last4, c.updated_at
  from public.llm_credential c
  where c.user_id = (select auth.uid());
$$;

revoke all on function public.my_llm_keys() from public, anon;
grant execute on function public.my_llm_keys() to authenticated;

create function public.delete_llm_key(p_provider text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.llm_credential
  where user_id = (select auth.uid()) and provider = p_provider;
$$;

revoke all on function public.delete_llm_key(text) from public, anon;
grant execute on function public.delete_llm_key(text) to authenticated;

-- Per-user rate limit for the coach functions: fixed windows, one row per user, bucket and window.
create table public.llm_rate_limit (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, bucket, window_start)
);

alter table public.llm_rate_limit enable row level security;
revoke all on public.llm_rate_limit from anon, authenticated;

-- Counts one call; false once the user is over the limit for the current window.
create function public.take_rate_token(p_user uuid, p_bucket text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  delete from public.llm_rate_limit where user_id = p_user and window_start < now() - interval '1 day';
  insert into public.llm_rate_limit (user_id, bucket, window_start, hits)
  values (p_user, p_bucket, w, 1)
  on conflict (user_id, bucket, window_start) do update set hits = public.llm_rate_limit.hits + 1
  returning hits into n;
  return n <= p_limit;
end;
$$;

revoke all on function public.take_rate_token(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.take_rate_token(uuid, text, int, int) to service_role;
