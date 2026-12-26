---
status: done
---
# Claude in the coach
## Now
Nothing runs. Finished on 2026-12-26. Leftovers are in `../later.md`.

Merged and live: 1 `fcea4f1` (#77, migration `20261226120000_llm_usage.sql`), 3 `eefe70b` (#80), 2 + 5 `7db3c16` (#79, #78 closed as included) and `98e3531` (#81), 6 `ab09dc2` (#83), 7 `86dff86` (#84), 8 `e3d2c76` (#85). Later changes to the coach's answers are in `../coach-chat/tasks.md`.
Costs measured with a real key: a chat turn 0.01 to 0.2 cents, a new plan 20 to 27 cents and about a minute, a plan change 7.5 cents; about $1 to $1.50 a month.
"early termination" lines in the functions' log are idle workers ending after 60 s: normal, none during a turn.
Waiting for the user: is the repo meant to be public? (`CLAUDE.md` says private; blocks nothing)
## Slices
- [x] 1. Engine: native adapter, coach and planner agents, usage, limit, migration, key test; covers P1, P2, P3
- [x] 2. Settings on web and phone: provider entry with steps, month's cost, limit, tool labels, and the provider switch in the chat; covers P4; after 1
- [x] 3. Planner reads the workout planning guide, no max attempts under 18; after 1
- [x] 5. Change the model of a saved key from the provider's live list, current default models (asked for on 2026-12-26); after 2 and the research
- [x] 4. Migration, deploy, paid check; covers P5 (effort low against medium dropped: a chat turn costs under a quarter of a cent)
- [x] 6. True answers: records with set and date, exact loads, plan count by code, stop signs kept, then the paid repeat
- [x] 8. The planner's words reach the lifter unchanged, notes in the lifter's own words, no false retraction, no double question, soreness is no gate
- [x] 7. "What the coach remembers": notes list with Delete, web and phone (health notes must be visible to the lifter)
