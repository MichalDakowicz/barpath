---
status: active
---
# Workout planning skill and MCP package
## Now
| Slice | Role | Brief | Branch or worktree | Waits for |
|---|---|---|---|---|
| 2 | senior | briefs/2-fixes.md (fix batch 1 of 3: trial and review findings) | `feat/workout-skill`, PR #74 | fixes; verifier repeats lifter 1 and the symptom case, merge |
| 5 | verifier | briefs/5-verifier.md | `fix/coach-undo-stale`, PR #73 at `a3e605d`, fixed, CI green | emulator pass, then merge |

Both were stopped by mistake and resumed on 2026-12-26 at the user's word (same agents, by message).
Claude in the coach moved to its own feature: `docs/pipeline/claude-coach/` (replaces briefs/7-builder.md, never started).
Next: merge 2, start 6 (briefs/6-senior.md), deploy functions and web, live proof P4 and P5.
Next runner errand: in worktree `agent-a82ce316a192e1016` delete the generated `supabase/functions/_shared/core.js`, then clean-up again (merged, safe).
Waiting for the user: is the repo meant to be public? (`CLAUDE.md` says private; blocks nothing)
## Slices
- [x] 1. CI workflow (PR #71, merged), green on `main`
- [ ] 2. The skill, covers P1, P2, P3; P1 and P3 passed, evidence/2/
- [x] 3. MCP server (PR #69, merged as `5e49c69`)
- [x] 4. Bad-token limit, exercise library per request, paging, starter lifts (PR #72, merged as `ef66acb`); live part of P5 open
- [ ] 5. Undo checks the plan has not changed, covers P6; touches core coach client, web and phone coach cards
- [ ] 6. Planning guide over MCP, deploy, live proof, covers P4 and live part of P5; after 2
