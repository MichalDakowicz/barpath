-- What the phone onboarding asks about the lifter. All optional: every step can be skipped.
-- onboarded_at is null for a new account (onboarding shows) and set once it is finished or skipped.

alter table public.profile
  add column experience text check (experience in ('lt1', '1to3', '3to5', '5plus')),
  add column bodyweight_kg numeric(5, 2) check (bodyweight_kg between 20 and 400),
  add column height_cm numeric(5, 1) check (height_cm between 100 and 250),
  add column sex text check (sex in ('male', 'female')),
  add column birth_year smallint check (birth_year between 1900 and 2100),
  add column days_per_week smallint check (days_per_week between 2 and 6),
  add column session_minutes smallint check (session_minutes in (45, 60, 90, 120)),
  add column priority_lifts text[] not null default '{}',
  add column onboarded_at timestamptz;

-- Accounts that exist already skip onboarding.
update public.profile set onboarded_at = created_at;
