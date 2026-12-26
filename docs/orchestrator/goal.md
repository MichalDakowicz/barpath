# Goal

_Set 2026-12-13 · status: active (drafted from the user's command; changes welcome)_

**Goal.** A strong outside AI (Claude.ai, ChatGPT, Claude Code) can connect to Barpath by URL and
read the lifter's data and create, edit and activate plans; then Phase 3 readiness continues:
nightly baseline → readiness score → morning card.

**In scope.** MCP server + token management on web Profile; Brief glitch (set logged halfway);
`baseline` + `readiness` (pg_cron), core readiness score, phone morning card, coach `get_readiness`.
**Not in this goal.** Autoregulation card, intake, Proactive coach, Phase 4.

## Done when

### Works
- [ ] An MCP client connects with only the URL (initialize, tools/list) and `save_plan` creates a plan that appears on web and phone after sync · proof: real MCP client session against the deployed function + web check
- [ ] Token create / copy / revoke on web Profile; a revoked token gets 401 · proof: browser run + curl
- [ ] Nightly baseline and readiness rows computed for the user; morning card shows verdict + one reason · proof: SQL check on the server, emulator screenshot
- [ ] `pnpm typecheck`, `pnpm test`, `pnpm test:functions`, `pnpm build` green · proof: run on the merged main

### Looks
- [ ] Every new view rated ≥ 8/10 by Claude, Codex and Gemini, light and dark, desktop and 375 px, then liked by the user · proof: scores + screenshot in chat

### Feels
- [ ] New controls have labels, focus states and no layout shift · proof: tester run

### Holds up
- [ ] Every MCP query runs under RLS as the token's user; tokens stored hashed, never logged; rate limited · proof: Opus audit with no blocker or major
- [ ] Readiness never says "don't train"; missing inputs drop out · proof: core tests

### Shipped
- [ ] Merged to main, functions and web deployed, migrations applied, TASKS.md and Brief updated, handoff written · proof: PR links
