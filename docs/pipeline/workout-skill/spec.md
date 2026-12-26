# Workout planning skill
**Goal:** any AI agent that loads the skill builds a sound, personal lifting plan (goal, split, exercises, sets, reps, RIR/RPE, loads, rest, progression, blocks) and can check, explain and adjust it.
With the Barpath MCP connected, the same knowledge comes with the connection and the plan lands in the app: skill and MCP ship as one working package.
**Not doing:** the in-app coach's prompt; cardio programming; diet plans; a calculator script; OAuth or a connector directory listing for the MCP.

## Behaviour
- Lives in `.claude/skills/workout-planning/`: a short `SKILL.md` (when to use, workflow, defaults, checks) and `references/*.md` opened only when needed.
- **General first.** `SKILL.md` and every reference except one work for any lifter in any chat, with no app, repo or MCP: the agent asks the lifter for what it needs, calculates loads from the formula or table, and gives the plan as a readable table.
- **Barpath is an optional layer.** One reference, `barpath.md`, is opened only when Barpath tools are available or the work is in this repo. It maps the general rules to the app: tool order, plan format and limits, block rules, landmarks, load progression, how core counts volume. Nothing outside that file depends on it.
- The skill folder is self-contained: no links out of it, except from `barpath.md`, so it can be copied or zipped into another agent.
- Every number names how sure it is (evidence or coaching convention); sources with links are in one file. Disagreements between sources are said, not hidden.
- Missing answers: ask only what changes the plan, assume and state the rest.
- Pain, medical conditions, pregnancy, minors: conservative rules and a clear point to send the lifter to a professional. No diagnosis, no drug advice.
- Agents that do not read `.claude/skills/` find it through one line in `AGENTS.md` and `CLAUDE.md`.

### MCP (PR #69 and what is left of it)
- PR #69 merges first, as it is (built, audited and deployed earlier), once CI runs on it.
- **Planning guide over MCP:** a read-only tool serves the skill's files by topic, so an agent in Claude.ai or ChatGPT, which cannot see this repo, gets the same knowledge. The files in `.claude/skills/workout-planning/` stay the only copy; the function's build step bundles them. The server instructions tell the agent to read the guide before it builds or changes a plan.
- **Bad tokens are rate limited** without blocking valid users who share an address (Claude.ai and ChatGPT call from shared servers).
- **No shared exercise library between requests** in the Edge Functions: one lifter's custom exercises never show up in another's calculations.
- **Undo of a coach change** checks that the plan has not changed since; if it has, it says so instead of throwing the newer plan away. Web and phone.

## Agreed with the user
- 2026-12-26: add a workout skill to this repo, researched (plans, goals, sets, reps, RIR, RPE...), several files are fine, as much useful data as makes better plans.
- 2026-12-26: it is also a general-purpose skill that does not require the MCP.

- 2026-12-26: finish the MCP along the way, so it all comes out as a working package.

- 2026-12-26: add Claude to the coach's provider list through Anthropic's OpenAI-compatible endpoint, own API key. Native Anthropic API with caching only later, if it is used a lot.

## Decided by me
- "Finish the MCP" means: merge #69, close its three open follow-ups in `TASKS.md`, serve the skill through it, deploy the functions, and prove the whole path live with the QA account.
- Branch from `main`, not from `feat/mcp-server` (PR #69): the skill does not depend on it.
- CI is missing in the repo, so it is its own small PR first (global rule).

## Risk
- Skill: low, only markdown that agents read; undo by reverting the PR. Wrong training advice is the real risk, so numbers are checked against the sources and against `packages/core`.
- MCP: high (public API, tokens, user data). Built by a senior, own review. Way back: redeploy the functions from the previous `main` commit; any migration only adds and stays compatible with the old functions.

## Proof
- P1: a fresh agent with only the skill folder and a lifter description (no MCP) produces a complete plan that passes the skill's own checklist (output, three different lifters).
- P2: every number in `barpath.md` matches `packages/core` and the MCP tool schemas (review with file and line).
- P4: live, QA account: an MCP client lists the tools, reads the guide, drafts, saves and activates a plan built by the guide; the plan shows on web (output, screenshot).
- P5: live: repeated bad tokens get 429, a valid token from the same address still works; two users with custom exercises do not see each other's in calculations (test); logs hold no tokens.
- P6: undo of a coach change after the plan was edited keeps the edited plan and tells the lifter why (web screenshot, core test).
- P3: every relative link in the skill resolves; the frontmatter is valid; no link leaves the folder except in `barpath.md` (output).
