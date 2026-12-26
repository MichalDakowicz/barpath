# Barpath MCP

Connect a remote AI client to Barpath to read your training data, calculate loads, and write plans you approve in that client's chat. You can connect by URL without OAuth or a model API key.

## Connect

1. In Barpath web, open **Profile → Connect an AI agent**, create a connector with a label for your client, and copy the link when it appears. Each account can have up to five tokens.
2. Use that link in your client. It has the form `https://barpath-api.dakowicz.xyz/functions/v1/mcp?key=<token>`.

   - Claude.ai. Open **Settings → Connectors → Add custom connector**. Paste the URL and choose **No sign-in**. [Claude connector setup](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
   - Claude Code. Run `claude mcp add --transport http barpath <url>` with your full connector URL. [Claude Code MCP setup](https://code.claude.com/docs/en/mcp)
   - ChatGPT. In **Plugins**, add a custom MCP server with the connector URL and select the option without OAuth. Availability and write permissions depend on your account and workspace. [Custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

Clients that support fixed request headers can use the URL ending in `/mcp` and send `Authorization: Bearer <token>`.

The token and the full connector URL are passwords. Keep them out of shared configs, screenshots, and logs. If a link leaks, revoke its token in **Profile → Connect an AI agent**, then create a new link and update the client.

## First plan

Connect, then tell the agent what you want, for example:

> Build me a strength plan in Barpath for 3 days a week, 60 minutes each. Read the planning guide first, ask me what you still need, and show me the plan before you save it.

It reads the guide, your profile, gym, and records, then shows a plan in the chat. No plan is saved until you say yes. Say whether to make the plan active too: a new one starts inactive.

## Tools

| Purpose | Tools |
| --- | --- |
| Learn how to plan | `get_planning_guide` |
| Read training data | `get_profile`, `get_gym`, `get_history`, `get_feedback`, `get_readiness`, `get_prs`, `get_plan`, `search_exercises` |
| Calculate | `calc_e1rm`, `calc_load`, `plate_math`, `weekly_volume` |
| Read and draft plans | `list_plans`, `get_plan_by_id`, `generate_plan_draft` |
| Apply changes | `save_plan`, `set_active_plan`, `update_profile`, `save_note` |

`get_planning_guide` returns the [workout-planning skill](../.claude/skills/workout-planning/SKILL.md) as Markdown, so an agent without this repo plans by the same rules. Without `topic` it returns `SKILL.md`. Each file in `references/` is a topic, named without `.md`: a link to `references/splits.md` means topic `splits`.

When replacing a plan, send the existing IDs for sessions you want to keep. If an ID is omitted, `save_plan` reuses it when the session name matches unambiguously, ignoring case and surrounding whitespace. The result warns which sessions received new IDs. `save_plan` rejects exercises marked avoid unless `allow_avoided` is true. Set it only when the lifter explicitly asks to include those exercises.

Plan writes are recorded in `plan_audit`. Audit history is excluded from backup export and import, and is deleted with the account.

## Rate limits

- A valid token: 60 requests a minute per account, then `429` with `Retry-After`.
- Unknown tokens (the right form, but revoked or never issued): `401`, and after 30 in a minute `429` with `Retry-After`. A missing or malformed token always gets `401`: it costs no lookup and is not counted. A valid token is still looked up and works during a flood, from any address.
- All token lookups in a function worker go through one database query at a time, up to 100 tokens each, so a flood of bad tokens cannot multiply the queries.
- The count of bad tokens is kept in the worker's memory. It starts again when the worker is replaced. Nothing about the token or the caller is stored or logged.
- There is no limit by address, on purpose. Claude.ai and ChatGPT send many lifters' requests from shared addresses. Address headers can also be forged by the client: the first entries of `X-Forwarded-For` always come from it.

## Known limits

- On conflict, the server's active plan wins and newer content wins. The web app refetches when the tab becomes visible or focused, keeping unsaved or failed edits and retrying failed saves. The mobile app refetches when it returns to the foreground.
- A date-only `cycle_start` means midnight UTC.

## Deployment

`pnpm deploy:functions` bundles the planning guide from `.claude/skills/workout-planning/`, so a change to the skill reaches connected agents, and the in-app coach on Claude, with the next deploy. A new file in `references/` becomes a topic without a code change.

The self-hosted function route must accept requests without a Supabase JWT at the gateway so the MCP function can verify its own token. The gateway must log paths without query strings. Keep query strings and Authorization headers out of proxy and runtime logs too. Apply the MCP audit migration before enabling plan writes so existing Coach builds can safely read their change history.
