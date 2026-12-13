# Orchestration: project

How agents ship and track this project. Rules and testing live in CLAUDE.md; the goal
lives in goal.md; the last session's state lives in handoff.md.

## Project

- Root: `barpath` (pnpm + Turborepo)
- Layout: `apps/mobile` (Expo), `apps/web` (Vite), `packages/core`, `supabase/` (migrations, Edge Functions)
- Blueprint: none
- Design source: CLAUDE.md → Design direction + `apps/web/src/styles.css` tokens; the phone app leads
- Task list: `TASKS.md`; decisions and handoff detail also in `docs/STATE.md`
- Brief: `60515152-635d-40b0-b364-fa0ca23decfd` (barpath)
- Tracking: both
- Engine: fleet (Codex Sol/Terra for non-UI builds, Claude Sonnet for UI, Claude/Codex/Gemini reviews)
- Regression pass at session start: when stale

## Shipping

- Autonomy: deploy. CLAUDE.md authorizes branch, commit, push, PR and squash-merge without asking,
  and applying migrations to the Barpath stack; the user asked for as little input as possible.
- New views: rated 1–10 by Claude, Codex and Gemini; when the scores are good, the screenshot goes
  to the user, who says whether they like it before merge.
- Phone tests: on the Android emulator on this PC (AVD `cache-qa`), not the user's phone, while
  the user is away.
- Deploy: `pnpm deploy:web`, `pnpm deploy:functions`
- Smoke-test URL: https://barpath.dakowicz.xyz
- Always ask first: anything destructive to the user's real data, infra outside the Barpath stack

## Models

builder Codex Sol (non-UI) / Claude Sonnet (UI) · tester Claude Haiku · gap auditor Claude Opus

## Open questions

- Emulator sign-in: the app only signs in with Google, and the emulator has no Play image or
  account (blocks: device checks of signed-in phone flows)
