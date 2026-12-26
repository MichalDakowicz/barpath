---
status: done
---
# Workout planning skill and MCP package
## Now
Finished on 2026-12-26: all slices merged and live, three cards sent to the user. Leftovers are in `docs/pipeline/later.md`.
Not proven: Claude.ai and ChatGPT as clients (only the official SDK), the phone's "Your maxes" on a device. The phone needs a new app build for slices 5 and 8.
Claude in the coach is its own feature: `docs/pipeline/claude-coach/`.
## Slices
- [x] 1. CI workflow (PR #71, merged), green on `main`
- [x] 2. The skill, covers P1, P2, P3 (PR #74, merged as `f7c9897`)
- [x] 3. MCP server (PR #69, merged as `5e49c69`)
- [x] 4. Bad-token limit, exercise library per request, paging, starter lifts (PR #72, merged as `ef66acb`)
- [x] 5. Undo checks the plan has not changed, covers P6 (PR #73, merged as `9abc391`; emulator 6 of 6)
- [x] 6. Planning guide over MCP, deploy, live proof, covers P4 and P5 (PR #76, merged as `00bf8b5`)
- [x] 8. "Your maxes" on Today shows only squat, bench, deadlift, overhead press (PR #75, merged as `15fb5d3`)
