-- A coach question with tappable answers: the assistant message keeps its options so the chat
-- shows them as tiles after a reload. Null for ordinary messages.
alter table public.chat_message
  add column ask jsonb check (ask is null or jsonb_typeof(ask) = 'object');
