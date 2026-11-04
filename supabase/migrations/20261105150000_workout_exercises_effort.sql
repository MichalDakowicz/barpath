-- Workout exercises (copied from the plan session, then edited mid-workout) and the user's
-- effort scale for showing RPE or RIR.

alter table public.workout
  add column exercises jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array');

alter table public.profile
  add column effort_scale text not null default 'rpe' check (effort_scale in ('rpe', 'rir'));
