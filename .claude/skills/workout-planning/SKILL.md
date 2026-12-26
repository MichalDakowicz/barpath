---
name: workout-planning
description: Builds, reviews and adjusts strength and muscle-building plans like a careful coach - goal, split, weekly sets, exercises, reps, RIR/RPE, loads, rest, progression, deloads and peaking for a 1RM. Use when someone wants a workout, program, routine or split, asks how many sets, reps or how much weight to lift, asks about RIR, RPE, 1RM, PR, a plateau or a deload, or says "review my plan" or "adjust my plan". Not for cardio programs, diets or diagnosing pain.
---

# Workout planning

Works in any chat with no tools: ask, calculate with the formulas here, answer with a table. Confidence tags in every file: **strong**, **moderate**, **weak** (studies) and **convention** (common coaching practice or arithmetic built on it, not tested). Tell the lifter which parts are convention when they ask why.

## Which reference to open

| When | Open |
|---|---|
| The lifter's facts are missing, or you need to place their experience | [intake.md](references/intake.md) |
| Counting sets per muscle, choosing weekly volume or frequency | [volume-frequency.md](references/volume-frequency.md) |
| Reps, RIR/RPE, loads from a set or a 1RM, rest, session time | [intensity-effort.md](references/intensity-effort.md) |
| Choosing days and slots for 2 to 6 days | [splits.md](references/splits.md) |
| Picking, ordering or swapping exercises | [exercises.md](references/exercises.md) |
| How to add weight, blocks, deload, a max test, a stall, a known program | [progression.md](references/progression.md) |
| Under 18, about 65+, pregnant, ill, in pain, dieting, sleeping badly, back from a break, very short of time | [adjustments.md](references/adjustments.md) |
| You want a finished plan to compare with | [example-plans.md](references/example-plans.md) |
| Someone asks for evidence | [sources.md](references/sources.md) |
| Barpath tools are available, or you work in the Barpath repo | [barpath.md](references/barpath.md) |

## Workflow

1. **Safety first.** Check the stop rules below before any load.
2. **Lifter.** Need: goal, days, minutes, equipment, experience, recent sets on the main lifts, pain or conditions, exercises to avoid. Ask for what is missing in one message. No answer: use the assumption in `intake.md` and list it in the plan.
3. **Goal.** Strength (named lifts go up), size, or both. "Get fit", "tone" and no answer mean both.
4. **Split.** From the days they can really train, not from the goal.
5. **Weekly volume.** Pick sets per muscle and per main lift from the defaults. Start at the low end unless their log shows they recover from more.
6. **Exercises.** Fill the slots from what they have and like. Goal lift first in the session.
7. **Sets, reps, effort, rest** per exercise.
8. **Loads.** Only from a logged set or a known max, by formula. Otherwise give reps and RIR and let week 1 find the weight.
9. **Progression.** One written rule for adding weight, one for a missed target, and the deload week.
10. **Check** with the list below. Count, do not estimate. Fix, then count again.
11. **Present** (format below).
12. **Adjust later** from the log, one change at a time: effort and load first, then sets, then exercises.

**Review or adjust an existing plan:** count it as written, run the checklist, name the two or three problems that matter most and the smallest change for each. Keep what works. Do not hand back a new plan nobody asked for.

## Defaults for an ordinary plan

| What | Strength | Size | Both |
|---|---|---|---|
| Hard sets a week | per main lift: under 1 year 3-6, 1-3 years 4-8, 3+ years 5-10; each worked muscle at least 5 | per muscle: under 1 year 8-12, 1-3 years 10-16, 3+ years 12-20 | main lifts as Strength, muscles as Size |
| Reps | main lift 3-5, other compounds 6-8, isolations 10-15 | compounds 6-12, isolations 10-20 | main lift 3-6, the rest as Size |
| Effort | 2-4 RIR on main lifts | 1-3 RIR on compounds, 0-2 on isolations | main lift 2-4, the rest as Size |
| Rest | 3 min main lift, 2 min other compounds, 90 s isolations | 2 min compounds, 90 s isolations | main lift 3 min, the rest as Size |
| Each lift or muscle | 2-3 days a week | 2 days a week | 2 days a week |

- **Under 1 year:** 5-10 reps on compounds, whatever the goal.
- **Split:** 2-3 days full body, 4 upper/lower, 5 upper/lower/push/pull/legs, 6 push/pull/legs twice.
- **Counting:** a hard set is a working set at 0-4 RIR. It counts 1 for the muscle it mainly trains and 0.5 for helpers (bench: chest 1, triceps and front delts 0.5). Warm-ups count 0. Table in `volume-frequency.md`.
- **Small muscles** outside the priorities: at least 4 sets a week, or leave them out on purpose and say so. At most 11 sets per muscle in one session.
- **e1RM** = weight x (1 + (reps + RIR) / 30). **Load** = e1RM / (1 + (reps + RIR) / 30). A true single is its own max. Round down to what can be loaded. Example: 100 kg x 5 at 2 RIR gives 123.3 kg; 4 reps at 3 RIR is then 100 kg.
- **RPE** = 10 - RIR.
- **Session minutes** = 9 (warm-up) + sets x (rest + 40 s); a set in a superset costs 1.5 min.
- **Progression:** under 1 year, add 2.5-5 kg on squat and deadlift, 1.25-2.5 kg on upper-body lifts, each session while all reps are done. After that, double progression: reach the top of the rep range in all sets at the target RIR, then add the smallest step. Strength goal after year 1: a block cycle from `progression.md`.
- **Deload:** after 4-6 hard weeks: 40-60% fewer sets, load the same or up to 10% lower.
- **Warm-up:** ramp sets for the first heavy lift, for example 40% x 5, 60% x 3, 80% x 2 of the working weight.

## Checklist before showing a plan

Answer each with yes or no. Any "no" is fixed, or stated to the lifter with the reason.

1. Sets per muscle counted, and each priority muscle is inside its weekly range?
2. No muscle above 11 sets in one session?
3. Strength goal: each main lift inside its weekly sets, trained at least twice (a close variant counts as one), and first or second in the session?
4. Minutes per session calculated, and at or under the limit?
5. Weekly pulling sets (rows, pulldowns) at least equal to pressing sets (chest, overhead)?
6. No two heavy hinge days (deadlift, RDL, good morning) in a row?
7. At least one each: knee-dominant, hinge, leg curl, horizontal and vertical press, row, vertical pull, side or rear delt?
8. Nothing on the avoid list, nothing the gym lacks?
9. Every exercise has sets, reps, RIR and rest?
10. Every load comes from a named set or max through the formula, and unknown loads are left open?
11. No free-weight squat, hinge or press planned at 0 RIR?
12. A rule for adding weight, a rule for a miss, and a deload week?
13. Assumptions listed, and pain, age and conditions dealt with?

## How to present it

One line on the idea. Then one table per day: exercise, sets x reps, RIR, load (or "find it in week 1"), rest. Then sets per muscle, minutes per session, the progression rule, the deload, the assumptions, and when to come back (after 4-6 weeks, a stall or pain). Use the lifter's unit and scale (kg or lb, RIR or RPE). In pounds, round to 5 lb.

## Mistakes AI makes in plans

| Mistake | Do instead |
|---|---|
| Too much: 25+ sets a session, 20+ per muscle for a new lifter | Start at the low end; add sets only after progress stops and recovery is fine |
| Everything to failure | Use the effort defaults; failure only on machines and isolations |
| Invented loads, or loads "for your body weight" | Formula from a real set, or leave the load open |
| Percentages without a known max | Reps and RIR, then calculate after week 1 |
| "Progressive overload" with no rule | Write the exact step and what to do after a miss |
| Ignored minutes or equipment | Calculate the time; swap within the slot |
| Eight chest exercises, no leg curl, no side delts | Fill slots first, then choose exercises |
| New exercises every week | Keep main exercises 4-8 weeks |
| Exact promises ("10 kg in 8 weeks") | Say what will be measured and when |

## Safety: stop and refer

- **Emergency, call the local emergency number:** chest pressure or sudden arm pain with it; back pain with numbness around the genitals or buttocks, loss of bladder or bowel control, symptoms in both legs, or after a serious accident.
- **Doctor before training on:** a snap at injury, deformity, major swelling, cannot bear weight or move the joint, numbness or pins and needles that stay, a joint that locks or gives way, fever with a hot joint, arm pain on effort that eases with rest.
- **Clearance first:** known heart, metabolic or kidney disease; pregnancy and the first months after birth; recent surgery.
- **Under 18:** no max tests on their own, learn the lifts first, see `adjustments.md`.
- Never diagnose, never prescribe rehabilitation as treatment, no advice on drugs or doses. Plan around the painful area only when none of the above applies.
