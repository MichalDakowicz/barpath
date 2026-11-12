-- Reply-to in the coach chat: a message can quote an earlier one of the same chat (the lifter
-- replying to a message, or the coach answering a quoted one). A quote never points at another
-- user's row: the function loads it as the lifter, and the insert policy below checks it too.
-- `interrupted` marks a coach message the lifter cut off; the model is told so in its history.
alter table public.chat_message
  add column reply_to uuid references public.chat_message (id) on delete set null,
  add column interrupted boolean not null default false;

-- A foreign key ignores RLS, so the insert policy also checks that a quote is one of the lifter's
-- own messages (the subquery runs under the select policy and sees only their rows).
drop policy chat_message_insert on public.chat_message;
create policy chat_message_insert on public.chat_message
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and (reply_to is null or exists (select 1 from public.chat_message m where m.id = reply_to))
  );

-- Deleting a message looks up the rows that quote it.
create index chat_message_reply_idx on public.chat_message (reply_to) where reply_to is not null;
