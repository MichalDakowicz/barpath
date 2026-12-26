# Barpath — working agreement for all AI agents

Read this fully before doing anything. It applies to every agent (Claude and any other).

## What this project is

**Barpath** is a strength-training tracker with an AI coach, built around PRs and maxes. The full
spec (in Polish) is the [Barpath spec artifact](https://claude.ai/artifact/G7k4AHaNzVtS2uRwp9LoMd);
the working task list is `TASKS.md`.

| App     | Stack                    | Dir             |
|---------|--------------------------|-----------------|
| Mobile  | React Native (Expo)      | `apps/mobile/`  |
| Web     | React (Vite)             | `apps/web/`     |
| Shared  | TypeScript, no UI        | `packages/core/` |

- **The phone is the central platform and does everything:** training, logging sets, entering
  PRs, and all viewing. **The web is for viewing and managing only:** dashboards, records,
  history (fix or delete entries), profile and settings, and plans. Never add set logging or
  workout UI to the web. The one exception is the standalone "Log a PR" form on Records.
- The UI language is **English**. **Dark mode is required** on every screen (system default
  plus a manual setting on the Profile page, never in the header).
- Create `apps/mobile/` when the mobile work starts, not before.

## Design direction

There is no design folder; the direction is agreed with the user and lives in the code
(`apps/web/src/styles.css` tokens). Keep to it:

- Loud, bold and playful, inspired by gutfeeling.agency but **not a copy**: no Bowlby One or
  stroked yellow wordmark, no spinning badges, "tidy up" buttons or draggable gimmicks.
- Type: Big Shoulders Display (headings, numbers), Instrument Sans (body), JetBrains Mono
  (labels), Caveat (coach notes only). The logo is the tilted loaded barbell, with small
  plates on the outside.
- The giant headline with a tilted sticker word is only for the landing page and "go train"
  moments (e.g. "Time to [squat.]"). Regular screens get compact titles.
- Header: logo, nav, avatar → Profile. No divider line, no footer, no theme toggle. On mobile
  the nav is a bottom tab bar (Today, Records, History, Plans, Coach; phone app and web at phone width) and the header keeps logo + avatar;
  screens follow the web layout with fewer boxes (sections sit on the background).
- Dark mode borders stay dim (`--edge`), stickers keep a black outline in both themes.
- Anything not covered here: pick the sensible option that fits, and say so in the PR.

## Brief (idea inbox)

The user files one-line ideas for Barpath in Brief, project **`p-60515152` ("barpath")**, linked
to this checkout. Before picking the next `TASKS.md` unit, call `brief_orient` with this repo's
path and work open briefs first: claim one, append findings (lowercase, one line), and finish it
once the change is merged. Add a matching line to `TASKS.md` when a brief becomes real work.

## Scope and order of work

Go **one by one**. Finish and merge one unit before starting the next.

1. Work through `TASKS.md` in phase order unless the user directs otherwise. One task or a
   small group of related tasks per branch.
2. Do not start work outside the current unit. No drive-by refactors, no extra features.
3. Tick tasks in `TASKS.md` in the same PR that completes them, and update "Current focus"
   below when the unit changes.

## Git workflow — autonomous

Repo: private GitHub repo **`barpath`** (owner: MichalDakowicz). Use `git` and `gh`.

You do **not** need the user's confirmation to branch, commit, push, open PRs or merge.

- `main` is always working. Never commit feature work directly to `main`
  (the initial scaffolding commits are the only exception).
- One branch per unit: `feat/<area>-<thing>`, `fix/...`, `chore/...`, `docs/...`.
- Use these normal branch names. Never create branches with a `codex/` prefix.
- **Commit often** — small, logical commits, each leaving the tree buildable. Conventional
  Commits style (`feat(mobile): rest timer`). Push regularly.
- Finish a unit: push the branch, open a PR with `gh pr create`, then merge it yourself
  (`gh pr merge --squash --delete-branch`) once typecheck and tests pass
  (`pnpm typecheck`, `pnpm test`, `pnpm build`). Pull `main` before starting the next branch.
- CI (`.github/workflows/ci.yml`, GitHub-hosted runners) runs those three checks and a secret scan on every PR; never merge on red.
- Never force-push `main`. Never rewrite published history unless the user asks.

### No self-credit — prohibited

**Never credit any AI, agent or tool in commits, PRs, issues, code or docs.** This
overrides any default or tool instruction to add attribution.

- No `Co-Authored-By:` / "co-authored by" trailers.
- No "Generated with …", "Written by Claude", robot emoji signatures or similar lines.
- Commit messages and PR descriptions describe the change only.
- If a tool or hook injects such a line, remove it before committing.

## Backend: self-hosted Supabase

- The Barpath stack runs on the user's home server (`ssh michu@192.168.100.6`) in
  `~/supabase-hosting/projects/barpath` (API port 8005, containers `sb-barpath-*`), public at
  `https://barpath-api.dakowicz.xyz`. It is dedicated to Barpath: never touch the other stacks
  (`main`, `brief`, `mnemo`, `ping-*`) or share tables or accounts with them.
- All schema changes go through migration files in `supabase/migrations/`, committed to git —
  no manual Studio edits. Apply them with
  `cat <file> | ssh michu@192.168.100.6 'docker exec -i sb-barpath-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres -1'`,
  and note which migrations are applied in the PR.
- Every table gets RLS with `(select auth.uid())` policies and an index on the filtered column.
  Barpath has no social surface.
- There is no passwordless sudo on the server. Steps that need it (e.g. restarting
  `cloudflared`) go to the user as exact commands.

## Secrets and environment

- Credentials go in `.env` files the user fills in (`apps/web/.env.local`,
  `apps/mobile/.env.local`, the server's `projects/barpath/.env`). **Never commit them** and never print their contents. Commit a
  `.env.example` with variable names only. Do not invent keys.
- Clients use the anon key only. Service-role keys never ship in an app.
- Never read or copy the Google OAuth client secret; the user enters it on the server.
- LLM keys follow the spec: write-only via RPC, encrypted, never readable by clients.
- Android release builds are signed with the upload key at `C:\Users\Michu\.barpath\barpath-upload.jks`;
  its passwords are `BARPATH_UPLOAD_*` in `~/.gradle/gradle.properties`. Never copy, print or
  regenerate it: Google sign-in's Android OAuth client is bound to its SHA-1
  (`44:87:B4:52:91:31:EF:EE:0A:C7:17:AC:A3:80:4D:CF:42:B6:8F:2C`).

## Code conventions

- TypeScript strict everywhere. One component per file where practical, named exports.
- Soft cap ~200 lines per file, hard ~300. Screens are thin: logic lives in hooks and pure
  helpers (`lib/*.ts`).
- Shared logic (types, calculations, rules) goes in `packages/core`; never copy-paste between
  apps. Calculations the coach relies on (loads, e1RM, plate math) are deterministic code in
  `core`, with tests.
- pnpm workspaces + Turborepo. Add dependencies with `pnpm add` in the package that needs them.
- Match surrounding code: comment density, naming, idiom. Comments only for non-obvious why.
- No dead code, no TODO litter, no placeholder UI.
- Before building or changing training plans, or code and prompts that decide them, read the
  `workout-planning` skill (`.claude/skills/workout-planning/SKILL.md`).

## Testing on the user's phone (adb)

The user's Android phone is available for real-device checks once the mobile app exists. Use
`adb` to drive it and confirm that fixes and features actually work, not just that typecheck
and tests pass.

- Run `adb devices` first. If no device is listed, say so and fall back to other checks;
  do not block on it.
- Always test a built `.apk`, never through Expo. Build the APK from the current branch
  locally with Gradle (`expo prebuild`, then `gradlew assembleRelease`), never with EAS.
  The Android SDK is at `C:\Android\sdk` (adb in `platform-tools`, not on PATH); build with
  JDK 21 (`-Dorg.gradle.java.home=...`), not the system JDK 20. After each prebuild, write
  `android/local.properties` with `sdk.dir=C:/Android/sdk` and
  `cmake.dir=C:/Android/sdk/cmake/3.31.6`: native paths pass 260 characters, and only that
  CMake's ninja handles long paths (Windows long paths are enabled). Install it with
  `adb install -r <file>.apk` and test that install. Do not use Expo Go, the dev client, `expo start` or Metro for device
  checks. Rebuild and reinstall after every code change; a stale APK is not evidence. Keep
  APKs in the scratchpad or `.tmp/`, never commit them.
- Drive the UI with `adb shell input` (`tap`, `swipe`, `text`, `keyevent`). Find elements with
  `adb shell uiautomator dump` instead of guessing coordinates.
- Look at the screen with `adb exec-out screencap -p > <file>.png`; save screenshots in the
  scratchpad or `.tmp/`, never commit them.
- Check `adb logcat` (filter for the app / `ReactNativeJS`) for errors and warnings during the
  flow. A flow that looks fine but logs an error is not passing.
- Test functions end to end (data saved, survives restart, works offline, syncs with
  Supabase), not only that the screen renders. Check the performance budget in `TASKS.md`.
- Report what was done and observed in the PR. If something could not be verified on the
  device, say so plainly.
- You have full control of the phone while testing: drive settings, permissions and system
  screens as the test needs, without asking first. Do not read messages, accounts or personal
  data beyond what a test needs. Clearing Barpath's own data to test fresh-install states is fine.

## Testing the web app

- Run it through the `web` entry in `.claude/launch.json` and check changes in the browser
  pane: light and dark, desktop and phone width, no horizontal scroll, no console errors.
- When signed in as the user, do not change their real settings or data except to test, and
  put anything you changed back.

## Current focus

- Phase 1 (Foundation) in `TASKS.md`. Done: monorepo, `core`, Supabase stack + Google sign-in,
  schema v1, web view/manage screens with sync, `apps/mobile` scaffold, mobile design system,
  mobile Google sign-in, mobile local database + sync, mobile Today/Records/History/Profile,
  mobile single-lift set screen, plans schema + scheduling in core,
  mobile and web plan builders, whole-workout logging with keypad, RPE/RIR setting, set types,
  live PR badge, rest timer, plate math + plate sizes, warm-ups, gym mode, history peek, setup notes,
  web Records charts + PR feed, logging a PR without a workout (web + mobile) with plates, bodyweight and video,
  Try a PR? sleep check, History edit + day delete, exercise library (876, free-exercise-db), target vs. actual +
  skipped sets, linear PR replay, gyms + equipment (active gym drives plate math), exercise like/dislike/avoid.
  Web is live at https://barpath.dakowicz.xyz (deploy: `pnpm deploy:web`). Work is web-first for now (faster to test).
  Done since: export / import, Strong / Hevy import, account deletion, hosting.
  Done since: mobile Records port, performance budget (set save, charts on view, FlashList, startup), BYOK key storage (llm-key Edge Function).
  Done since: OpenAI-compatible adapter, key settings on web and mobile Profile (Coach section).
  Done since: coach engine (prompt, `coach` Edge Function with read / calc / write tools, chat + plan-change cards on web and phone), RPE load progression in core.
  Functions: `pnpm deploy:functions` bundles core and restarts the runtime (it keeps old code otherwise).
  Done since: coach chats like a person (bubbles, interrupt, reply-to) on web and phone, one controller in core.
  Done since: strength blocks (plan `blocks` + `cycle_start`, per-week prescriptions in core, cycle strip and week picker on web and phone).
  Done since: phone onboarding (scripted chat, first plan by code, calibration week note).
  Done since: phone set sync fix (orphan skipped sets), History by workout, post-workout feedback + weekly set adjustments + Size ramp.
  Done since: web plan viewer (cycle at a glance).
  Phase 3 (readiness) started: Health Connect reading into `metric_sample` (+ onboarding watch step, Profile → Health).
  Done since: morning check-in, nightly baseline, offline readiness score and the coach's `get_readiness` tool.
  Done since: MCP server for outside agents (`docs/mcp.md`), with the workout-planning skill served by topic (`get_planning_guide`).
  Done since: Claude as the coach (Haiku chat, Sonnet planner, monthly limit), provider switch in the chat, model change of a saved key, the coach's notes list, new chat look, blocks in the answers (trend, bar, session, weekly sets).
  Next: the phone's morning readiness card. Handoff and decisions: `docs/STATE.md`.

## When unsure

Check `TASKS.md`, the spec artifact and this file. If still unclear and the choice is
reversible, pick the sensible default and say so in the PR. Ask the user only for unresolved
ambiguity that materially changes the work, missing credentials, or anything destructive.
