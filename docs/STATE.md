# Barpath — state and handoff

Read at the start of every session; update at the end of every unit and session. No personal
hosts, keys, IPs or paths here (those live in memory / `CLAUDE.local.md`).

_Last updated: 2026-11-13, Phase 3 started (Health Connect unit in progress)._

## Current unit

- Unit: Phase 3 → Readiness, unit 1: Health Connect + `metric_sample` + onboarding watch step.
- Branch: `feat/mobile-health-connect` (from `main`). PR: none yet.
- Build order for Phase 3: (1) Health Connect + `metric_sample` + watch step → (2) `checkin` →
  (3) nightly `baseline` → `readiness` + core score → (4) morning card, coach `get_readiness`,
  autoregulation card → (5) `intake_item` / `intake_log` → Proactive coach if time.
- Out of scope: cardio (no cardio exercises or features; steps and exercise minutes are only stored).

## Built

- Phase 1 and 2 core work, see `TASKS.md` and CLAUDE.md → Current focus.

## Decisions (made by the user — do not re-ask)

- 2026-11-13 Health Connect reads HRV (RMSSD), sleep (with stages), resting HR, heart rate,
  steps and exercise sessions. Read only. Health Connect has no stress type and no SDNN.
- 2026-11-13 First connect backfills 30 days; then reads on app open (at most hourly) and once a
  day in the background (expo-background-task / WorkManager) when background read is granted.
- 2026-11-13 No watch: onboarding step "Connect Health Connect" / "No watch", skipped quietly,
  never nagged; Profile → Health connects later, shows last sync and sources, disconnects.
- 2026-11-13 The user's watch: Redmi Watch through Mi Fitness → Health Connect (may not export
  HRV or resting HR; readiness must work with any subset).
- 2026-11-13 `metric_sample` stores daily values per (kind, source app, device, day).
- 2026-11-13 pg_cron 1.6.4 is preloaded on the Barpath database (`cron.database_name = postgres`),
  so the nightly baseline uses pg_cron.
- 2026-11-13 Check-in: a Today card in the morning (until you check in or start a workout), one
  per day, skippable, editable that day. Stress, fatigue 1–5 as numbered chips with end labels
  (1 = good end); soreness per muscle group. Optional "slept ~h" when Health Connect has no sleep
  for last night.

- 2026-11-13 Device finding: Mi Fitness (3.59) writes sleep with stages, steps, exercise, SpO2 and
  heart rate only during workouts to Health Connect; no HRV, no resting HR, no all-day heart rate,
  and it has no setting for more. The phone also holds steps/sleep from Google Fit, Fitbit and the
  phone itself, so readiness must pick one source per kind (the one with the most days).

## Open questions (ask the user, a/b/c/d)

- Unit 3/4: readiness weights and the morning card's wording (ask once unit 1 shows which
  metrics Mi Fitness actually exports).
- Unit 2: how per-muscle check-in soreness relates to the existing next-day soreness card.

## Known risks

- Health Connect background reads need Android 14+ and the background permission; without it
  the app reads on open only.

## Project gotchas

- See memory `android-build-env`: prebuild then rewrite `android/local.properties`, JDK 21,
  stale JS bundle when only `packages/core` changed.

## Test data rules

- Only records named "QA …" with obviously fake values. Never a real password. Snapshot the
  user's real data before touching it; delete QA data when done.

## Remaining work after this unit

1. Unit 2 `checkin`, then units 3–5 above, then Proactive coach.
