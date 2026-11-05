-- The home server's Ollama is reached over plain http on the Docker network. The llm-key Edge
-- Function only accepts that for origins the operator listed (LLM_PRIVATE_ORIGINS); everything
-- else still has to be public https there, so the table only needs to rule out other schemes.

alter table public.llm_credential drop constraint llm_credential_base_url_check;
alter table public.llm_credential
  add constraint llm_credential_base_url_check check (base_url ~ '^https?://' and length(base_url) <= 300);
