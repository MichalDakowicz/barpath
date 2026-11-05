-- Coach data: the chat history, notes the coach saved about the lifter, and a log of every change
-- the coach proposed or made (with the before-state, so each can be undone). All owner-only.

create table public.chat_message (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 20000),
  created_at timestamptz not null default now()
);

create index chat_message_user_time_idx on public.chat_message (user_id, created_at);

create table public.coach_note (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note text not null check (char_length(note) between 1 and 500),
  created_at timestamptz not null default now()
);

create index coach_note_user_idx on public.coach_note (user_id, created_at);

-- A coach change. A plan change starts as 'proposed' with the full new sessions in `after`; the
-- lifter accepts (the app writes `after` to the plan and marks it applied), edits or rejects it.
-- A profile change is applied at once. `before` is what undo restores.
create table public.change_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('plan', 'profile')),
  status text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'undone')),
  summary text not null check (char_length(summary) between 1 and 500),
  plan_id uuid references public.plan (id) on delete set null,
  before jsonb,
  after jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index change_log_user_time_idx on public.change_log (user_id, created_at desc);
create index change_log_plan_idx on public.change_log (plan_id);

alter table public.chat_message enable row level security;
alter table public.coach_note enable row level security;
alter table public.change_log enable row level security;

create policy chat_message_select on public.chat_message
  for select to authenticated using ((select auth.uid()) = user_id);
create policy chat_message_insert on public.chat_message
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy chat_message_delete on public.chat_message
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy coach_note_select on public.coach_note
  for select to authenticated using ((select auth.uid()) = user_id);
create policy coach_note_insert on public.coach_note
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy coach_note_delete on public.coach_note
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy change_log_select on public.change_log
  for select to authenticated using ((select auth.uid()) = user_id);
create policy change_log_insert on public.change_log
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy change_log_update on public.change_log
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The coach reads and writes with the lifter's own JWT, so these grants are all it needs.
grant select, insert, delete on public.chat_message, public.coach_note to authenticated;
grant select, insert, update on public.change_log to authenticated;
