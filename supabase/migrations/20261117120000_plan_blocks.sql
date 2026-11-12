-- Training blocks for plans: a strength cycle (accumulation, deload, intensification, ...) kept on the plan row.
-- blocks: [{ "id": text, "kind": text, "weeks": int }]. Empty means block-less: the plan loops its sessions as before.
-- The sessions stay the weekly template; each week's sets, reps, RIR and loads are computed from the block in code.
-- cycle_start: when the current cycle began; workouts started before it do not count toward the cycle position.

alter table public.plan
  add column blocks jsonb not null default '[]'
    check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 12),
  add column cycle_start timestamptz;
