-- Plates are picked by size (the sizes a gym has), each counted as plenty: 20 plates.
-- Profiles still on the first default move to the new one.

alter table public.profile
  alter column plates set default '[
    {"kg": 25, "count": 20}, {"kg": 20, "count": 20}, {"kg": 15, "count": 20}, {"kg": 10, "count": 20},
    {"kg": 5, "count": 20}, {"kg": 2.5, "count": 20}, {"kg": 1.25, "count": 20}
  ]';

update public.profile
set plates = (select jsonb_agg(jsonb_set(p, '{count}', '20')) from jsonb_array_elements(plates) p)
where plates = '[
  {"kg": 25, "count": 8}, {"kg": 20, "count": 2}, {"kg": 15, "count": 2}, {"kg": 10, "count": 2},
  {"kg": 5, "count": 2}, {"kg": 2.5, "count": 2}, {"kg": 1.25, "count": 2}
]'::jsonb;
