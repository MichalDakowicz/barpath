-- Set types: warm-up and cool-down sets are logged but kept out of records; failure and drop
-- sets are work sets with a marker.

alter table public.workout_set
  add column kind text not null default 'normal' check (kind in ('warmup', 'normal', 'failure', 'drop', 'cooldown'));
