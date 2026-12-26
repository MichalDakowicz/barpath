# Barpath: using the skill with the app

Open this only when Barpath tools are available or you work in the Barpath repo. The general rules still decide **what** is a good plan. This file says how the app counts, changes and stores it. Kilograms only.

The plan tools (`save_plan`, `list_plans`, `generate_plan_draft`...) belong to the Barpath MCP server. The coach inside the app has tools of its own, and the lifter accepts a card.

The MCP server also hands out this skill: `get_planning_guide` without a topic is `SKILL.md`, topic `x` is `references/x.md`.

## Order of calls

1. `get_profile`: goal, experience, birth year, days, minutes, priority lifts, effort scale, saved notes. Do not ask again for what is there.
2. `get_gym` (bars, plates, dumbbells, equipment), `get_plan` (active plan and, with blocks, the current week), `get_prs`, `get_history` (default 30 days; at most 365 days and 150 sets), `get_feedback` (soreness, workload, sets against MEV and MRV), `get_readiness` when it is about today.
3. Ask what the profile has no field for: pain, medical conditions, pregnancy, recent surgery, any warning symptom in SKILL.md, equipment not listed, wishes. Then only what is still empty.
4. `generate_plan_draft`: useful for valid ids and structure. Never save it as it is: see "Fix the draft".
5. `search_exercises` for every id you add. Never guess ids. Never use one marked `avoid` unless the lifter asks for it now; then `allow_avoided: true`.
6. `calc_e1rm` from a recent set, then `calc_load` (e1RM, reps, RIR, and `bar_kg` for barbell lifts). `get_prs` holds all-time bests with the set and date behind each: check the date before you load from one.
7. Show the plan as a table, say what the app will change week by week, **get a yes**, then `save_plan`.
8. `activate: true` only when they want it now. It switches the old plan off. New plans start inactive.
9. `save_note` for lasting facts (injury, schedule, dislikes), one short sentence. Ask before you save it. A stop sign from SKILL.md goes in with `health: stop_sign`, a doctor's yes with `health: cleared`: until then the coach in the app proposes no plan.

**Edits:** `save_plan` replaces the whole session list. Start from `get_plan` (another plan than the active one: `list_plans`, then `get_plan_by_id`), send all sessions, keep their `id`s: history and "next session" hang on them. Leave out `blocks` to keep the cycle, send `[]` to remove it. To restart the cycle now, send a new `cycle_start`.

**Undo:** the app has no Undo for `save_plan`. Before you replace a plan, keep what `get_plan_by_id` returns, so you can save it back. One case is refused, on a save-back and on any edit: the apps allow more than 6 work sets on one exercise, `save_plan` does not. Then ask the lifter whether to cut sets or split the exercise into two entries. Never trim just to get it through. Cards from the in-app coach and the weekly set changes never overwrite your save: once it changed the sessions, an accepted card can no longer be undone and an open one for that plan can no longer be accepted. A new plan from the coach also cannot be undone after a change to its name, days, blocks or active state.

## Plan JSON

```json
{
  "name": "Strength 2 days",
  "training_days": [1, 4],
  "activate": false,
  "blocks": [
    { "id": "acc", "kind": "accumulation", "weeks": 4 },
    { "id": "del1", "kind": "deload", "weeks": 1 },
    { "id": "int", "kind": "intensification", "weeks": 3 },
    { "id": "real", "kind": "realization", "weeks": 1 },
    { "id": "test", "kind": "test", "weeks": 1 },
    { "id": "del2", "kind": "deload", "weeks": 1 }
  ],
  "sessions": [
    { "id": "a", "name": "Squat day", "exercises": [
      { "exerciseId": "squat", "rest": 180, "sets": [
        { "reps": 4, "rir": 3, "weight": 112.5 }, { "reps": 4, "rir": 3, "weight": 112.5 },
        { "reps": 4, "rir": 3, "weight": 112.5 }, { "reps": 4, "rir": 3, "weight": 112.5 }] },
      { "exerciseId": "bench", "rest": 120, "sets": [
        { "reps": 8, "rir": 3, "weight": 72.5 }, { "reps": 8, "rir": 3, "weight": 72.5 }, { "reps": 8, "rir": 3, "weight": 72.5 }] },
      { "exerciseId": "seated_cable_rows", "rest": 120, "sets": [
        { "reps": 10, "rir": 2 }, { "reps": 10, "rir": 2 }, { "reps": 10, "rir": 2 }] }] },
    { "id": "b", "name": "Bench day", "exercises": [
      { "exerciseId": "bench", "rest": 180, "sets": [
        { "reps": 4, "rir": 3, "weight": 80 }, { "reps": 4, "rir": 3, "weight": 80 },
        { "reps": 4, "rir": 3, "weight": 80 }, { "reps": 4, "rir": 3, "weight": 80 }] },
      { "exerciseId": "romanian_deadlift", "rest": 120, "sets": [
        { "reps": 8, "rir": 3 }, { "reps": 8, "rir": 3 }, { "reps": 8, "rir": 3 }] },
      { "exerciseId": "lat_pulldown", "rest": 120, "sets": [
        { "reps": 10, "rir": 2 }, { "reps": 10, "rir": 2 }, { "reps": 10, "rir": 2 }] }] }
  ]
}
```

It shows the format, not a full plan. Loads: squat e1RM 140, bench e1RM 100, 20 kg bar. On a new plan leave out session ids.

| Field | Limit |
|---|---|
| `name` | plan 1-80 characters, session 1-60 |
| `training_days` | 1 = Monday to 7, no repeats; `[]` = no fixed days |
| `sessions` | 1-14. Unique ids. They run in order and loop; a missed day moves the session, it is not skipped |
| `exercises` | up to 20 per session |
| `sets` | 1-20 per exercise, **at most 6 work sets** |
| set | `reps` whole 1-100; `weight` 0-1000 kg, optional; `rir` 0-10, optional; `kind`: `warmup`, `normal`, `failure`, `drop`, `cooldown` |
| `rest` | 0-900 s |
| `blocks` | up to 12, 1-8 weeks each, unique ids; kinds as in the example |
| `save_note` | 500 characters, 50 notes in total (a stop sign is saved past that) |

## Write week 1, the app writes the other weeks

With blocks, the sessions are the **template of week 1**. The app calculates each week from it. **Never** write week 5 or a deload into the template. The cycle moves one week for each calendar week with a finished workout; a week off pauses it. After the last block it starts again from the same template.

| Block | Sets (normal sets only) | Reps | RIR | Load |
|---|---|---|---|---|
| accumulation | same | same | minus 1 from week 3, minus 2 from week 5, never below 1 | follows the RIR |
| deload | half, rounded up | same | plus 2 | 90% |
| intensification | one fewer, at least 2 | minus 2, at least 2 | same in week 1, then minus 1, never below 1 | recalculated |
| realization | one fewer, at least 2 | at most 2 | 1 | recalculated |
| test | first lift: 3 singles at 91%, 98%, 102% of e1RM. Rest: as deload | | 2, 1, 0 | rounded to plates |

Default cycle: accumulation 4, deload 1, intensification 3, realization 1, test 1, deload 1 = 11 weeks. Sets are cut from the end. Failure and drop sets stay as written, except in deload and test weeks, where they are removed.

**Who gets which blocks.** The draft gives the default cycle with max attempts to everyone, beginners too, except size lifters and those who by birth year can be under 18. Change it before saving:

| Lifter | `blocks` |
|---|---|
| Under 1 year, under 18, pain, pregnant or a medical condition, size goal | `[]` |
| 1+ years, healthy, no wish to test | accumulation 4, deload 1, intensification 3, deload 1 |
| 1+ years, adult, healthy, wants a max | the default cycle |

**Under 18:** never plan a max test: no `test` or `realization` block, no PR attempt. Estimate from a set of 3 to 5 reps with 2 in reserve.

**Without blocks** the same sessions come every week. Blank weights get a suggestion from the last effort, written ones stay. The phone proposes a deload only from weekly feedback, so tell the lifter your deload rule (a new lifter: the two triggers).

**A template that works with the cycle:**
- Main lift **first**, 4 sets of 4 at **3 RIR** with a weight. That gives RIR 3, 3, 2, 2, then 3 sets of 2 at 3, 2, 2, then 3 x 2 at 1. Starting at 2 RIR puts weeks 3-4 at 1 RIR, harder than this skill advises.
- Top set first, back-off sets after it.
- **Test week makes a max attempt of one lift in every session:** the first exercise with a planned weight or with a logged e1RM in the last 90 days. So start each session with a different lift that is safe to max, and put a repeated lift second. Otherwise tell them which attempts to skip.
- **Realization cuts everything to 2 reps**, with heavier loads (lateral raise 15 x 10 kg becomes 2 x 15 kg), and intensification takes 2 reps off. Tell the lifter: keep the lighter day and the accessories at the week-1 reps and weight, in realization with half the sets.

**After the cycle:** the template does not learn. Recalculate the loads from the new e1RM and save, or the next cycle repeats the old weights.

## When to write a weight

| Case | Do |
|---|---|
| Main lift in a plan with blocks | write it, from `calc_load` at the template's reps and RIR |
| Any lift in a plan **without** blocks that has history | leave it out. The app fills in the last weight and suggests the next one. A written weight stays the same forever and gets no suggestion |
| Accessory with history | leave it out |
| The same lift twice a week at different reps, no blocks | another exercise for the lighter day (front squat, incline press), or write the weight on **both** days and say when to raise it. A blank one starts from the last session whatever its reps: after bench 85 x 5 at 2 RIR the app suggests 87.5 kg for 3 x 8 too, the formula gives 78.6 |
| No history | leave it out and give the starting weight in chat, or "find it in week 1" |

**The app's suggestion for a blank weight**, from the RPE of the heaviest set last time: up to 6.5: +5%; up to 7.5: +2.5%; up to 8: +2.5%; up to 9: hold; above 9: -5%. It needs logged effort. What follows:
- Reps at RIR 2-3 progress by themselves. **Sets at 1 RIR only hold, sets at 0 RIR go down.** For those, tell the lifter to raise the weight when the reps are done.
- Without a barbell the smallest step is 2.5 kg. For light dumbbells tell them to add reps first.
- During a workout: more than 1 RPE off target changes the next set by 2.5% per RPE, 7.5% at most.
- After a deload a blank weight starts from the lighter deload load. Tell them to go back to the one before.

**e1RM** is Epley, as in this skill, from sets of up to 10 reps. `calc_load` rounds down to plates with `bar_kg`, otherwise to the nearest 2.5 kg. **Weighted pull-ups** (`pullup`): the tools treat the added weight as the whole load. Calculate with body weight as in [intensity-effort.md](intensity-effort.md) instead.

## How the app counts sets

Use as many sessions as training days: the app counts weekly volume as if every session is done once a week.

Each work set counts 1 for the exercise's **primary** muscles only. Helpers count 0. Six lifts have a fixed muscle: squat quads, bench chest, deadlift hamstrings, overhead press shoulders, row back, pull-up back.

| | This skill | The app |
|---|---|---|
| Helpers | 0.5 | 0 |
| Triceps, biceps | presses and rows add half | only direct work |
| Glutes | from squats and hinges | only glute exercises |
| Shoulders | front, and side/rear, apart | one group |

So the app shows **lower** numbers. Judge the plan with this skill's count, and use the app's count only against its own MEV and MRV.

`get_feedback` has the app's count in `weekly_sets`. `weekly_volume` uses finer names and only an exercise's first muscle: squat is quadriceps, bench chest, deadlift hamstrings, overhead press shoulders, row and pull-up lats, but cable rows are middle back. Add lats and middle back for the back, or use `get_feedback`.

**MEV-MRV per week** (hard sets in the app's count, **convention**; `get_feedback` shows the lifter's own values):

| Muscle | `lt1` | `1to3` or unknown | `3to5` | `5plus` |
|---|---|---|---|---|
| Chest | 5-12 | 6-18 | 8-22 | 9-23 |
| Back | 5-14 | 6-20 | 8-25 | 9-26 |
| Shoulders, biceps | 5-14 | 6-21 | 8-26 | 9-27 |
| Triceps | 4-10 | 5-14 | 6-18 | 7-19 |
| Quads | 5-11 | 6-16 | 8-20 | 9-21 |
| Hamstrings | 4-11 | 5-16 | 6-20 | 7-21 |
| Glutes | 2-9 | 3-13 | 4-16 | 4-17 |
| Calves | 5-9 | 6-13 | 8-16 | 9-17 |
| Abs | 2-11 | 3-16 | 4-20 | 4-21 |
| Traps | 2-9 | 2-13 | 2-16 | 2-17 |
| Forearms | 2-7 | 2-10 | 2-12 | 2-13 |

## Weekly set changes from feedback

The phone proposes them after a week with feedback; the lifter accepts. Do not build them into the plan.

| Feedback for a muscle | Next week |
|---|---|
| Still sore, or workload too much | 1 set fewer, not under MEV |
| Pump low or OK, workload easy or right, recovered | more sets |
| Great pump, or soreness not answered | no change |
| Most muscles strained, or the last two sessions worse than expected | deload: half the sets |

- **No blocks:** a 6-week ramp from MEV to MRV: 5 weeks up, then a deload, then again from MEV. At most 2 sets per muscle a week and 6 per exercise. So start at the **low end** of this skill's range, at or a little above MEV. A higher start is allowed; the app adds nothing until the ramp passes it.
- Give a muscle two exercises if it should grow past 6 sets per session slot.
- **With blocks:** only accessories change (not the first exercise, not the six lifts), and sets are added only after accumulation weeks.
- During an accepted deload the saved sessions hold half the sets. Seen that? Do not "repair" it, the app restores them.

## Rest and warm-ups

- Default rest without `rest`: squat, bench, deadlift 180 s; overhead press 150; row, pull-up 120; other compounds 150; the rest 90. Write `rest` when your plan differs, or the time estimate is wrong.
- **Leave warm-ups out.** The lifter taps "Warm-ups" on a barbell lift: empty bar x 10, 40% x 5, 60% x 3, 80% x 2. Warm-ups written into a plan keep their week-1 weight in every block. Count the minutes anyway.

## Fix the draft

`generate_plan_draft` uses goal, gym, preferences and e1RMs. Of the birth year it only reads whether they can be under 18: then it has no blocks. It **ignores** minutes, experience, any other age, health, priority lifts and notes, so run the checklist on it and edit.

| The draft | Change |
|---|---|
| Same volume at every experience level, max attempts for beginners and for those who do not want them | compare with the volume range; set `blocks` by the table above |
| Main lifts at 2 RIR (4 or 5 reps) | with blocks: 4 reps at 3 RIR and a new load |
| Accessories of a size plan at 1 RIR | 2 RIR, or the suggested weight never goes up |
| Loads from all-time bests | check the date in `get_prs`; older than 3 months: leave the weight out |
| Plank as 3 x 10 reps | a crunch or leg raise, or see holds below |
| Not cut to the minutes | calculate the time, trim |
| 2-3 days: about 3 sets a week for arms, calves and abs, 3-6 for chest | add sets to the priorities |
| Hams from a hinge only, no leg curl when a barbell is there | add a leg curl |
| Writes weights on main lifts of a size plan | remove them, or they never go up |
| 4-6 days: deadlift twice a week, each time next to squats | swap one for a Romanian deadlift or hip thrust |

## What the app cannot hold

Put the nearest thing in the plan and **tell the lifter the rest in chat**.

| Wanted | In the plan | In chat |
|---|---|---|
| Rep range 8-12 | one number, the middle (10) | "8 to 12 is fine" |
| Superset | the exercises one after the other, `rest` 45-60 on the first | which ones to pair |
| Hold in seconds (plank) | a crunch or leg raise instead; or the plank with any reps | the seconds |
| Tempo, pause, grip, range | a variation from the library if there is one | the cue |
| AMRAP | last set `kind: "failure"` only if failure is meant, otherwise a normal set | "as many as you can with 1 left" |
| % of 1RM | the weight from `calc_load` | the percentage if they ask |
| Another rep scheme in one week only | nothing | say it when that week comes |
| Optional day, "either/or" exercise | the main choice | the option |
| Cardio, mobility | nothing | a line of advice at most |

## Where each fact comes from

| Topic | Code |
|---|---|
| Plan shape, next session | [plan.ts](../../../../packages/core/src/plan.ts), [coach/change.ts](../../../../packages/core/src/coach/change.ts) |
| Blocks and weekly prescription | [blocks.ts](../../../../packages/core/src/blocks.ts), [prescribe.ts](../../../../packages/core/src/prescribe.ts) |
| Counting, landmarks | [muscles.ts](../../../../packages/core/src/muscles.ts), [volume.ts](../../../../packages/core/src/volume.ts), [landmarks.ts](../../../../packages/core/src/landmarks.ts), [coach/calc.ts](../../../../packages/core/src/coach/calc.ts) |
| This skill's count, for the coach in the app | [coach/planCheck.ts](../../../../packages/core/src/coach/planCheck.ts) |
| Weekly changes | [adjust.ts](../../../../packages/core/src/adjust.ts), [adjustSets.ts](../../../../packages/core/src/adjustSets.ts) |
| Load suggestions, e1RM | [progression.ts](../../../../packages/core/src/progression.ts), [hints.ts](../../../../packages/core/src/hints.ts), [e1rm.ts](../../../../packages/core/src/e1rm.ts) |
| Rest, warm-ups | [exercises.ts](../../../../packages/core/src/exercises.ts), [warmup.ts](../../../../packages/core/src/warmup.ts) |
| The draft | [coach/generate.ts](../../../../packages/core/src/coach/generate.ts) |

If the code and this file disagree, the code is right: fix this file. The coach in the app reads `SKILL.md` and this file too, without the sections that [build-core.mjs](../../../../supabase/scripts/build-core.mjs) names by heading.
