-- What the coach showed under a message: a chart, a loaded bar, a session or weekly sets, as a snapshot of
-- the lifter's data at that moment. Null for ordinary messages. The function writes it, the apps draw it.
-- `v` is the version of the shape and `text` the one line shown by an app that does not know the component.
-- The policies and grants of chat_message cover the new column, Clear chat and account deletion take it along,
-- and an app or function that does not know the column goes on as before.
-- The text is 1 to 600 characters, in three parts because a count in a regular expression stops at 255.
-- Way back: put the earlier function back; the column can stay. To remove it too:
--   alter table public.chat_message drop column blocks;
alter table public.chat_message
  add column blocks jsonb
  constraint chat_message_blocks_check check (
    blocks is null
    or (
      role = 'assistant'
      and octet_length(blocks::text) <= 48000
      and jsonb_path_exists(blocks, 'strict $ ? (@.type() == "array" && @.size() >= 1 && @.size() <= 2)')
      and jsonb_array_length(jsonb_path_query_array(blocks, 'strict $[*] ? (
        @.type() == "object" && @.id.type() == "string" && @.v.type() == "number" && @.v >= 1 && @.v < 100
        && @.component.type() == "string" && @.text.type() == "string" && @.text like_regex "^.{1,200}.{0,200}.{0,200}$" flag "s")')) = jsonb_array_length(blocks)
    )
  );
