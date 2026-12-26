---
status: active
---
# Workout planning skill and MCP package
## Now
| Slice | Role | Brief | Branch or worktree | Waits for |
|---|---|---|---|---|
| 2 | senior | briefs/2-senior.md | `feat/workout-skill`, own worktree | the skill and its PR |
| 4 | reviewer | briefs/4-reviewer.md | `fix/mcp-hardening`, PR #72, CI green | findings; then one fix batch with "`weekly_volume` counts starter lifts as unknown" |
| 5 | senior | briefs/5-senior.md | `fix/coach-undo-stale`, own worktree | the fix and its PR |

Next: reviewer and verifier on the skill (2); review of 4; then 6. Delete remote `feat/mcp-server` once 4 is rebased.
Waiting for the user: is the repo meant to be public? (`CLAUDE.md` says private; blocks nothing)
## Slices
- [x] 1. CI workflow (PR #71, merged), first run on `main` green
- [ ] 2. The skill, covers P1, P2, P3; touches `.claude/skills/workout-planning/`, `AGENTS.md`, `CLAUDE.md`
- [x] 3. MCP server (PR #69, merged as `5e49c69`)
- [ ] 4. Bad-token limit, exercise library per request, covers P5; touches `supabase/functions/`, `packages/core/src/exercises.ts` and its readers
- [ ] 5. Undo checks the plan has not changed, covers P6; touches core coach client, web and phone coach cards
- [ ] 6. Planning guide over MCP, deploy, live proof, covers P4 and live part of P5; touches `supabase/functions/mcp/`, build and deploy scripts, `docs/mcp.md`; after 2, 4
