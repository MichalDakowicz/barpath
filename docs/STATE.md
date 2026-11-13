# Barpath — state and handoff

Read at the start of every session; update at the end of every unit and session. No personal
hosts, keys, IPs or paths here (those live in memory / `CLAUDE.local.md`).

_Last updated: 2026-11-13, Health Connect merged (#67); check-in unit in progress._

## Current unit

- Unit: Phase 3 → Readiness, unit 2: `checkin` (one morning card on Today).
- Branch: `feat/checkin` (from `main`). PR: none yet.
- Build order for Phase 3: (1) Health Connect + `metric_sample` + watch step (done, #67) →
  (2) `checkin` → (3) nightly `baseline` → `readiness` + core score → (4) morning card, coach
  `get_readiness`, autoregulation card → (5) `intake_item` / `intake_log` → Proactive coach if time.
- Out of scope: cardio (no cardio exercises or features; steps and exercise minutes are only stored).

## Built

- Phase 1 and 2 core work, see `TASKS.md` and CLAUDE.md → Current focus.
- Health Connect → `metric_sample`, onboarding watch step, Profile → Health (#67; migration
  `20261121120000_metric_sample.sql` applied).

## Decisions (made by the user — do not re-ask)

- 2026-11-13 Health Connect reads HRV (RMSSD), sleep (with stages), resting HR, heart rate,
  steps and exercise sessions. Read only. Health Connect has no stress type and no SDNN.
- 2026-11-13 First connect backfills 30 days; then reads on app open (at most hourly) and once a
  day in the background (expo-background-task / WorkManager) when background read is granted.
- 2026-11-13 No watch: onboarding step "Connect Health Connect" / "No watch", skipped quietly,
  never nagged; Profile → Health connects later, shows last sync and sources, disconnects.
- 2026-11-13 The user's watch: Redmi Watch through Mi Fitness → Health Connect.
- 2026-11-13 `metric_sample` stores daily values per (kind, source app, device, day).
- 2026-11-13 pg_cron 1.6.4 is preloaded on the Barpath database (`cron.database_name = postgres`),
  so the nightly baseline uses pg_cron.
- 2026-11-13 Check-in: a Today card in the morning (until you check in or start a workout), one
  per day, skippable, editable that day. Stress, fatigue 1–5 as numbered chips with end labels
  (1 = good end). Optional "slept ~h" when Health Connect has no sleep for last night.
- 2026-11-13 Check-in and the "Sore today?" card merge into one morning card: soreness 1–5 for
  yesterday's trained muscles (also saved to `session_feedback`, so weekly set changes keep
  working) plus "Anything else sore?" chips for other muscles.
- 2026-11-13 Readiness weights adapt to what exists: HRV 35%, resting HR 20%, sleep 25%,
  check-in 20%; missing parts drop out and the rest scale up.
- 2026-11-13 Morning card copy: short verdict + one reason line, e.g. "Normal day: train as
  planned." / "Take it lighter: drop a set or 5% (slept 5h40, stress 4)." / "Good day for a PR
  attempt." Never says don't train.

## Device facts

- Mi Fitness (3.59) writes sleep with stages, steps, exercise, SpO2 and heart rate only during
  workouts to Health Connect; no HRV, no resting HR, no all-day heart rate, and no setting for
  more. Health Connect also holds steps/sleep from Google Fit, Fitbit and the phone itself, so
  readiness picks one source per kind (the one with the most days in the baseline window).

## Open questions (ask the user, a/b/c/d)

- None right now.

## Known risks

- Health Connect background reads need the background permission; without it the app reads on
  open only. The daily job was verified with a forced run only.

## Project gotchas

- See memory `android-build-env`: prebuild then rewrite `android/local.properties`, JDK 21,
  stale JS bundle when only `packages/core` changed, R8 keep rule for WorkManager.
- Re-running onboarding on the real account rewrites `profile.onboarded_at`: snapshot and restore.

## Test data rules

- Only records named "QA …" with obviously fake values. Never a real password. Snapshot the
  user's real data before touching it; delete QA data when done.

## Remaining work after this unit

1. Units 3–5 above, then Proactive coach.
