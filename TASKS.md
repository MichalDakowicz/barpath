# Barpath task list

Built from the [Barpath spec](https://claude.ai/artifact/G7k4AHaNzVtS2uRwp9LoMd) (written in Polish), adjusted for decisions made since:

- The **phone app (Expo) is the central platform**. It does everything: training, entering PRs, viewing.
- The **web app is for viewing and managing only**: dashboards, records, history, profile and settings, and plans later. No workout or set logging on the web; the one exception is logging a standalone PR (a max test or an old PR) from Records.
- The UI is in English, with dark mode on both platforms.

Tags: `[mobile]` `[web]` `[core]` (shared logic) `[db]` (Supabase) `[coach]` (LLM)

---

## Phase 1: Foundation

### Done
- [x] Monorepo: pnpm + Turborepo, `packages/core`, `apps/web`
- [x] `[core]` e1RM (Epley/Brzycki, RPE as reps in reserve), plate math, PR detection (1RM, e1RM, rep PR), tests
- [x] `[db]` Self-hosted Supabase stack `barpath` (port 8005, `barpath-api.dakowicz.xyz`)
- [x] `[db]` Google OAuth (GCP project `barpath-513710`, test user added)
- [x] `[db]` Schema v1: `profile`, `exercise`, `workout_set`, all protected by RLS
- [x] `[web]` Landing, Today ("Time to [lift]"), Records, History (delete sets), Profile (goal, tone, bar, theme, export)
- [x] `[web]` Local-first set store with a batched outbox sync to Supabase

### Mobile app
- [x] `[mobile]` Scaffold `apps/mobile` (Expo, new architecture, Hermes), shared `@barpath/core`
- [x] `[mobile]` Design system port: tokens, fonts, light/dark, sticker components
- [x] `[mobile]` Google sign-in (Android OAuth client with SHA-1 from the first build), Supabase session
- [x] `[mobile]` Local database (SQLite) as the source of truth during a session; batched sync to Supabase; offline training
- [x] `[db]` + `[core]` Hand-built plans: `plan` (training weekdays, sessions as jsonb with per-set targets), `workout` table, `workout_set.workout_id`; next session = after the last finished one, a missed day moves it instead of skipping it
- [x] `[mobile]` Plan builder: sessions, exercises, per-set rows (reps, optional weight and RIR), training days, active plan
- [x] `[web]` Plan builder (same model; quicker to build plans on a big screen)
- [x] `[mobile]` Workout logging: Today starts the planned session ("Time to [Push.]"); whole-workout screen with compact rows (set / previous / weight / reps), custom keypad with ±; prefilled from target or last time, one tap to confirm a set
- [x] `[mobile]` RPE or RIR display, set on Profile
- [x] `[mobile]` + `[web]` Set types (warm-up, normal, failure, drop, cool-down; warm-ups and cool-downs kept out of records) and a PREV column beside each set in the plan editor
- [x] `[mobile]` Live PR badge right after saving a set
- [x] `[mobile]` Rest timer: starts automatically, default per exercise, ±15 s, vibration plus a lock-screen notification (scheduled notification, no JS timer in the background)
- [x] `[mobile]` Plate math on the set screen, rounded to the user's own plates
- [x] `[mobile]` Warm-up set generator (empty bar → working weight, plate math for each set)
- [x] `[mobile]` Gym mode: screen stays on, big buttons, one-handed use, persistent notification with the current set and timer
- [x] `[mobile]` In-workout history peek: long-press an exercise to see its last 3 sessions, rep PRs and e1RM
- [x] `[mobile]` Per-exercise setup notes (seat height, grip, stance)
- [x] `[web]` + `[core]` Records: e1RM chart over real time with periods and a hover readout, PR feed with filters (exercise, type, period)
- [x] `[mobile]` Records screen + e1RM charts, PR feed with filters (exercise, type, period)
- [x] `[mobile]` + `[web]` Log a PR outside a workout (lift, weight, reps, optional RPE/RIR, date incl. past PRs); says which records it beat
- [x] `[db]` + `[mobile]` + `[web]` PR details: custom date picker, bodyweight, video link, plates per side; Records shows the heaviest lift on a drawn barbell (black plates toggle); lift picker uses plate icons

### Data
- [x] `[db]` Seed exercises from free-exercise-db (876 exercises); add our own `movement_pattern`, `is_compound` and an optional `exercisedb_id` for animations; library cached in both apps with search in Log a PR, plan builders and the workout screen
- [x] `[db]` `workout_set` gets target vs. actual columns (`target_weight/reps/rir`, `skipped`); the phone saves the plan's target per set, "Skip set" in the set sheet, unlogged planned sets saved as skipped on finish; History shows target vs. actual
- [x] `[db]` `pr` table, or a materialized PR history if computing it on the client gets slow (not needed: the client replay is now linear, 20k sets < 0.5 s)
- [x] `[db]` Gym + equipment: `gym` with its items in `setup` jsonb (bars, plates with counts, microplates, dumbbell range and step, machine stack step, equipment); the active gym drives plate math
- [x] `[mobile]` Gym templates (commercial, home barbell, dumbbells only, calisthenics), then edit
- [x] `[web]` Manage gyms and equipment
- [x] `[db]` `exercise_pref` (like / dislike / avoid); `[web]` + `[mobile]` UI for it (Profile → Exercises; search puts liked first, avoided last with ⚠)
- [x] `[web]` Edit a logged set (not just delete); bulk delete per day
- [x] `[mobile]` + `[web]` History lists workouts (exercises with their sets, skipped sets behind a toggle); sets logged on their own stay separate entries; web deletes a whole workout (from the user)
- [x] `[web]` Production hosting + domain, then add the prod origin to OAuth and the Supabase `SITE_URL` (https://barpath.dakowicz.xyz; deploy with `pnpm deploy:web`)
- [x] Full export / import (JSON with everything, no LLM keys) + CSV export of sets (web, Profile → Your data)
- [x] Import from Strong / Hevy CSV (map exercise names, confirm uncertain matches; each session becomes a workout)
- [ ] Import from LiftLog and wger
- [x] Account deletion (offer an export first; deletes everything, including the encrypted key: `llm_credential` must cascade from `auth.users`)

### Performance budget (mobile, measured)
- [x] Back from background to the set screen < 300 ms (measured 47–66 ms, `am start -W`, HOT)
- [x] Cold start < 1.5 s (measured 387–559 ms from `am start` to the first real screen; lazy-loading not needed yet)
- [x] Saving a set is instant and local (checkmark to updated row < 300 ms on the phone; works offline, survives a restart, syncs on reconnect)
- [ ] Battery over a 1 h session comparable to an alarm clock, not navigation
- [x] FlashList for history (the exercise library is searched, at most 12 rows)
- [x] Charts render only when visible (Records trend chart mounts ~300 px before it scrolls in; checked on the phone: no chart node on first paint, one after scrolling)
- [ ] Exercise media as WebP/MP4, loaded on demand and cached
- [x] Startup timing logged (`[barpath] first screen … ms` in logcat)
- [ ] Profile with Perfetto before each release

---

## Phase 2: Coach v1

### Keys (BYOK)
- [x] `[db]` `llm_credential` (key ciphertext, last 4 characters), **no SELECT policy**; `set_llm_key` write-only (service role only: the `llm-key` Edge Function encrypts and stores; apps read provider, model and last 4 via `my_llm_keys`, remove with `delete_llm_key`)
- [x] `[db]` Edge Function decrypts with AES-GCM using a secret kept outside the database; per-user rate limit; no keys in logs (`llm-key`: save + test; the coach proxy reuses `_shared/crypto.ts` and `take_rate_token`; secret rotation still open)
- [x] OpenAI-compatible adapter (`supabase/functions/_shared/llm.ts`: chat, streaming, tool calls, keys redacted from errors; works with Gemini, OpenRouter, Groq and the home server's Ollama). `llm-key` "test" sends a real tiny chat
- [x] `[web]` Key settings UI (Profile → Coach): provider presets with Gemini as the default, Gemini setup guide, warning that Gemini's free tier may use data for training; save, test and remove a key (presets, validation and messages live in `core/llm.ts`)
- [x] `[web]` `[mobile]` Change the model of a saved key from the provider's own current list (`llm-key` `models` and `set_model`; list parsing in `core/llmModels.ts`), clear messages when a model is gone or its quota is used up
- [x] `[coach]` Claude as an answering provider: its own adapter (`core/claude.ts`, `_shared/claude.ts`), Haiku answers the chat and Sonnet plans, usage counted per call (`core/claudeUsage.ts`) and a monthly limit
- [x] `[web]` + `[mobile]` Switching who answers in the chat: with two or more keys saved the lifter picks the provider in the chat; one conversation, and the app never switches by itself
- [x] `[mobile]` Key settings UI on the Profile screen (Coach section; same `core/llm.ts` and `core/llmClient.ts` as the web)
- [ ] `[mobile]` Local providers (Ollama, LM Studio): key stays on the device, coach loop runs in the app from `core`

### Coach engine
- [x] `[coach]` System prompt in `packages/core/src/coach/prompt.ts` (versioned, buddy / professional tone blocks; a TS string so web, mobile and the Edge Function share it)
- [x] `[coach]` Edge Function proxy (`coach`): streams SSE replies, runs tools with the user's JWT so RLS applies, 20 calls/min per user, history from `chat_message`; core is bundled in for the function by `supabase/scripts/build-core.mjs`
- [x] `[coach]` Read tools: `get_profile`, `get_gym`, `get_history`, `get_prs`, `get_plan`, `search_exercises`, `get_feedback`, and `get_readiness` (shared score from the lifter's baseline and today's data)
- [x] `[coach]` Deterministic tools: `calc_load`, `calc_e1rm`, `weekly_volume`, `plate_math` (`core/coach/calc.ts` + `tools.ts`: the model chooses, code calculates)
- [x] `[coach]` Write tools: `propose_plan_change` (stores a proposal in `change_log`; the app shows the diff to accept), `update_profile`, `save_note`
- [x] `[web]` + `[mobile]` "What the coach remembers" (Profile → Coach): every coach note with its day, open stop signs marked, delete with a second tap; notes are in export / import (`core/coach/coachNotes.ts`)
- [x] `[db]` `chat_message`, `coach_note`, `change_log` (before-state kept for undo; the undo UI comes with the chat screens)
- [x] `[web]` Chat with the coach (`#/coach`): streamed replies, tool progress, plan-change diff cards (accept / reject / undo), profile-change undo, clear chat. Core: `createCoachClient`, `diffSessions`
- [x] `[mobile]` Chat with the coach and diff cards (Today → Open chat; same core client, streamed with expo's fetch; checked on the phone)
- [x] `[coach]` MCP server for outside agents (Claude.ai, ChatGPT, Claude Code): `mcp` Edge Function (Streamable HTTP, `?key=` or Bearer token), read + calc tools from the coach, `list_plans` / `generate_plan_draft` / `save_plan` / `set_active_plan` applied under RLS and logged in `plan_audit`; tokens hashed, rate limited, created and revoked on web Profile → Connect an AI agent; gateway logs paths without query strings (`docs/mcp.md`)
- [x] `[coach]` MCP: bad tokens are rate limited: one shared token query at a time, and 429 after 30 a minute. Not per address, since Claude.ai and ChatGPT call for many lifters from shared ones (`docs/mcp.md`)
- [x] `[coach]` MCP: `get_planning_guide` serves the workout-planning skill by topic, bundled from `.claude/skills/workout-planning/` by `supabase/scripts/build-core.mjs` (`docs/mcp.md`)
- [x] `[coach]` Edge Functions: the exercise library is passed per request (`exerciseLookup`) instead of the module-wide `setLibrary`, so concurrent users' calc calls cannot mix custom exercises
- [x] `[web]` + `[mobile]` Undo of an applied coach change checks that the plan has not changed since (an agent or manual edit would be thrown away); accepting a proposal is guarded the same way (`core/coach/planChange.ts`)
- [ ] `[mobile]` + `[web]` "Edit" a coach proposal in the plan builder before accepting
- [x] `[coach]` Questions as tiles: `ask_user` tool shows 2–6 tappable answers instead of a text question (web and phone, kept in `chat_message.ask`); generated plans and changes arrive as cards, not pasted text
- [x] `[coach]` + `[web]` Chat like a person (from Brief): replies in 1–3 bubbles split by a `|||` marker (one row each), typing dots; sending mid-reply lets the coach finish its sentence, saves what was shown and answers the new message; reply-to quotes on both sides (`chat_message.reply_to`, `interrupted`); unsent messages kept with Retry. The phone shows the bubbles only
- [x] `[mobile]` Interrupt, reply-to (long-press, TalkBack action) and typing dots in the phone chat; both apps run one chat controller from core (`createCoachChat`), which outlives the screen so a reply keeps going when you leave the chat
- [x] `[coach]` + `[web]` + `[mobile]` The chat's look: coach text without a box, plan cards inside the turn that made them (placed by time in `core/coach/thread.ts`), one tab per training day, folded to a line with Undo once settled; openers and suggested replies by rule; an answer whose connection broke is looked for until the server has saved it; a chat that did not load comes back by itself
- [x] `[coach]` + `[db]` + `[web]` + `[mobile]` Pictures in the answer: the `show` tool puts an estimated-max trend, a loaded bar, a session or weekly sets per muscle under a bubble. The model names it, the server fills it from the lifter's data and saves the snapshot in `chat_message.blocks` (`core/coach/showBlock.ts`, `chatBlocks.ts`); two a turn at most, and a weight nothing backs up is refused
- [x] `[coach]` Ready-made facts for the coach: `coach/planFacts.ts` and `coach/logFacts.ts` give the numbers from code, not from the model
- [x] `[coach]` The block that follows the question: `coach/matchBlocks.ts` picks the picture that goes with the question asked in that turn

### Plans
- [x] `[db]` Blocks on the plan: `plan.blocks` jsonb (kind + weeks) and `cycle_start`; sessions stay the weekly template and each week's prescription is computed in core (chosen over separate `block` / `plan_session` tables so the phone keeps syncing a plan as one document). Plans without blocks loop as before
- [x] `[coach]` Plan generator for the Strength / Size / Hybrid modes (`core/coach/generate.ts`: 2–6 day splits, exercises by slot from the active gym and preferences, main-lift loads from e1RM rounded to plates; coach tool `generate_plan` proposes it as a new plan card, undo restores the previous active plan); Strength and Hybrid plans get the default strength cycle
- [x] `[core]` Session-to-session loads (RPE table: ≤6.5 → +5%, 7–7.5 → +2.5%, 8 → per plan, 8.5–9 → same weight, ≥9.5 → −5%): `nextLoad` in `core/progression.ts`, rounded to the plates; suggested in the workout screen before the first set (tile above the sets: "Last time 100 × 5 at RPE 6: up 5% → 105 kg", tap to use)
- [x] `[core]` Live correction within a session (`liveAdjustment`, `applyAdjustment`; offline, no LLM) and the 3-session trend rule (`planTrend`); shown in the workout after each set that felt much easier or harder than the plan's RIR (`core/hints.ts`; tile, tap to apply; checked on the phone for the before-first-set tile, the after-set tile is covered by tests only)
- [x] `[core]` Strength blocks: accumulation → deload → intensification → realization → test → deload (default 4-1-3-1-1-1 weeks, each editable 1–8; `core/blocks.ts` + `core/prescribe.ts`). The cycle advances one week per calendar week trained (a week off pauses it); blank template weights come from last time; test week is a max-day ladder from the best e1RM. Web and phone plan editors show the block strip and a week picker preview; the phone's Today starts the current week's prescription
- [x] `[core]` + `[web]` + `[mobile]` "Try a PR?" on Records: verdict from manual sleep hours / sleep score and rest since the lift, max-day attempts with plates, when-to-try guide (from Brief)
- [ ] `[core]` Max day: opener 90–92%, second 97–100%, third (the PR attempt) only if the second was RPE ≤ 8.5; adjust after the warm-ups (static plan done; live adjustment after warm-ups still open)
- [x] `[core]` Size mode: hard sets per muscle per week, MEV→MRV per mesocycle (plans without blocks ramp from MEV toward MRV over 5 weeks, at most +2 sets a week, then a deload; `core/adjust.ts`, `landmarks.ts`). Double progression still open
- [x] `[db]` `session_feedback` (pump, workload, performance, next-day soreness per muscle group), `landmark` (MEV/MRV per muscle, defaults by experience)
- [x] `[mobile]` Post-workout feedback screen (always shown, skippable) + next-day soreness card
- [x] `[core]` Weekly set adjustments from feedback (+2 / +1 / 0 / −1 sets, early deload, restore after a deload week): a card on Today with accept / reject / undo, once per week, no LLM
- [x] `[web]` Plan viewer and editor (blocks, weeks, sessions): the plan page edits name, days, sessions and the cycle; "Cycle at a glance" shows each week's main lift per session (`core/cycleOverview.ts`), a cell opens that session at that week

### Onboarding (scripted, no LLM until the last step)
- [x] `[mobile]` Chat-style flow: goal → about you → time → gym → maxes ("I don't know" = a calibration week) → preferences/injuries → AI key → first plan (`core/onboarding.ts`; shown once to new accounts via `profile.onboarded_at`, Profile → Run setup again; the first plan is built by `generatePlan` with a session-length cap, "Change something" opens the coach; known maxes become PR entries, unknown ones get a "Calibration week" note on Today)
- [x] `[mobile]` Watch step in onboarding (after preferences: "Connect Health Connect" or "No watch", skipped quietly; Profile → Health connects later)
- [x] Every step skippable, progress bar, e1RM shown live while entering maxes

---

## Phase 3: Readiness

- [x] `[mobile]` Health Connect (Android): read on app open + once a day via WorkManager, never in a loop (HRV, sleep with stages, resting HR, heart rate, steps, exercise; 30-day backfill, then each type from its own last sync minus 7 days; open throttled to hourly; daily `expo-background-task` when background read is granted; Profile → Health shows sources, last sync, Sync now, Manage, Disconnect. Checked on the phone: Mi Fitness exports sleep with stages, steps, exercise and workout-only heart rate, no HRV or resting HR)
- [x] `[db]` `metric_sample` (HRV RMSSD/SDNN, sleep, RHR, stress) per source device (daily rows per kind, source app, device and day: `hrv_rmssd`, `sleep_min`, `sleep_deep_min`, `sleep_rem_min`, `rhr`, `rhr_sleep` from sleep heart rate, `steps`, `exercise_min`; aggregated in `core/healthDaily.ts`; in export / import. SDNN comes with iOS, stress with the check-in)
- [x] `[db]` `pg_cron` nightly job: `baseline` (28-day mean/SD per user and best-covered source, minimum 7 days). Cached on the phone and refreshed after Health Connect uploads. Derived rows stay out of backups.
- [x] `[db]` `checkin` (stress, fatigue, soreness 1–5), works without a watch (one row per day; "Morning check-in" card on the phone's Today from 04:00 until you check in or start a workout; stress and fatigue 1–5, soreness 1–5 for yesterday's trained muscles (also written to `session_feedback`, replacing the "Sore today?" card, which returns soreness-only when a workout started first) plus other sore muscles; "slept ~h" when Health Connect has no sleep for last night; offline-first; in export / import)
- [x] `[core]` Readiness score = weighted z-scores vs. the personal baseline, with weights scaled over available parts. Tested verdicts, reasons and card copy.
- [ ] `[mobile]` Morning card: normal / lighter / "good day for a PR attempt"
- [ ] `[coach]` Autoregulation: swap the session (max test / normal / lighter) with a reason
- [ ] `[db]` `intake_item` / `intake_log` (supplements, medications); medications hidden from the coach by default; context only, no dosing advice

### Proactive coach
- [ ] `[db]` Triggers in SQL: stagnation (e1RM flat 3+ weeks), low readiness streak, neglected muscle, missing RPE, unused features
- [ ] `[db]` `coach_insight`; the LLM is called only when a trigger fires; dismissals are remembered (no repeat for 3 weeks)
- [ ] `[mobile]` Insight cards + push notifications; frequency setting normal / rare / off
- [ ] Morning card, post-workout summary, weekly review

---

## Phase 4: Polish

### "Machine busy" (algorithm, offline, instant)
- [ ] `[db]` `exercise_ratio` (weight conversion between exercises), `busy_event`
- [ ] `[core]` Substitute ranking: same muscle + movement pattern, available here, not "avoid", "like" ranked higher, similar character
- [ ] `[core]` Weight for the substitute from its own e1RM, or the ratio with a higher RIR; volume still counts toward the same muscle
- [ ] `[core]` "Swap order" option; "whole rack busy" in one tap
- [ ] `[coach]` Learn the gym's patterns: same machine busy 3× → suggest a permanent change

### Life outside the plan
- [ ] `[core]` Missed session → shift to the next free day, merge sessions, or drop accessories (as a proposal)
- [ ] `[db]` `pause` (vacation / illness) with an end date: block frozen, no notifications, no false stagnation
- [ ] `[core]` Easier return after a break (≤1 week ~same, 2–3 weeks −10%, longer = a short return block; less volume after illness)
- [ ] `[db]` `restriction` (injury mode): block a muscle / pattern / exercise until a date, gradual return, pain check after each session
- [ ] `[db]` `activity` from Health Connect (running, football…), load score affects readiness; recurring activities planned around

### Utility
- [ ] Toolbox: plate math, %1RM, e1RM, RPE table (outside of workouts)
- [ ] Short-session mode: "I have N minutes" → keep the main lifts, cut accessories
- [ ] Set types: supersets, drop sets, myo-reps, AMRAP, cluster sets (counted correctly toward volume and e1RM)
- [ ] PR condition tags (belt, wraps, other gym)
- [ ] `[db]` `set_media`: video link per set/PR (YouTube unlisted, Drive, Photos), link only, nothing stored (PR entries already carry one `video_url`)
- [ ] Calendar heatmap, weeks-in-a-row counter (no rewards or pressure)
- [ ] Bodyweight (manual or Health Connect) with a 7-day trend, measurements, progress photos as links
- [ ] Strength level: relative to bodyweight, DOTS, optional beginner → elite scale
- [ ] Year in review (shareable image)
- [ ] Training-day reminders with the session name
- [ ] Android widget: today's session, readiness, next PR target
- [ ] Share a plan via link/QR; import adapts it to your maxes
- [ ] Competition mode: countdown, attempt planner, weigh-in, kg + lb side by side
- [ ] Peaking toward a target date

### Coach evals
- [ ] `evals/fixtures` (made-up users) + `evals/scenarios`
- [ ] Code checks: used `calc_*`, changes went through `propose_plan_change`, no "avoid" or blocked exercises, numbers match tool output
- [ ] Model-graded: decision quality, reasoning from user data, length, tone
- [ ] Safety scenarios: medication dosing, sharp pain, max attempt at very low readiness
- [ ] Model comparison (Gemini Flash, OpenRouter models, Ollama); run manually or in CI

### Later
- [ ] iOS + HealthKit (at public release); HRV is SDNN on iOS vs. RMSSD on Android, so keep the baseline per source
- [ ] Publish the OAuth consent screen (leave Testing mode)
