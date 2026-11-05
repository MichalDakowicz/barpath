-- Target vs. actual: what the plan asked for when a set was logged in a workout, and sets the
-- lifter skipped (logged with the planned numbers, kept out of records and volume).

alter table public.workout_set
  add column target_weight numeric(6, 2) check (target_weight >= 0),
  add column target_reps smallint check (target_reps between 1 and 100),
  add column target_rir numeric(3, 1) check (target_rir between 0 and 10),
  add column skipped boolean not null default false;
