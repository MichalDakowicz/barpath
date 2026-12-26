# Claude in the coach: full Anthropic setup

**The user asked for:** a full Anthropic setup for the in-app coach, on an API budget of $100 a month. As cheap as possible without a worse answer. Agentic: Haiku as the base, for speed, Sonnet for heavy work such as plans.

## What the lifter gets

- Profile → Coach has "Claude" as a provider. They paste an API key; Test says whether it works.
- Everyday chat is answered by Haiku 5.5. Anything that builds, reviews or changes a plan, or needs real analysis (a plateau, a comeback, a meet), is worked out by Sonnet 5.6 and comes back as the same card and bubbles as today.
- They see what the coach cost this month and can set a monthly limit.
- With two or more keys saved, they choose in the chat which one answers (asked for on 2026-12-26: a free Gemini question now and then, Claude for the rest). One conversation, whoever answers.
- For every provider but Claude they can change the model of a saved key, from the provider's own current list, without pasting the key again (asked for on 2026-12-26).
- Otherwise Gemini, OpenRouter, Groq and "Other" work as before.

## How it works

**Native Messages API** through the official SDK (`npm:@anthropic-ai/sdk`, pinned), not the OpenAI-compatible address: that one has no prompt caching, and caching is the largest saving.

**Two agents in one Edge Function**
1. *Coach*, `claude-haiku-5-5`, effort `medium`. Same prompt rules, tone, bubbles and tools as today, but **without** `generate_plan` and `propose_plan_change`. Instead it has one tool, `plan_work` (task, and what the lifter wants in their own words). So plan writing cannot stay on Haiku by a wrong guess of the model: the tool set decides.
2. *Planner*, `claude-sonnet-5-6`, effort `medium`. Runs only when `plan_work` is called. Fresh context: its own fixed prompt, then the task, the last few chat messages word for word, and facts the code loads up front (profile and notes, gym, active plan with position, PRs, volume, feedback, readiness), so it does not spend turns fetching them. Tools: the read and calc tools, `generate_plan_draft`, `propose_plan_change` and a new `propose_plan` for a complete plan of its own. No `ask_user`: when something it needs is missing it says so in its answer and the coach asks.
   With a card it also writes the words for the lifter (idea, adding weight, a miss, deload, assumptions, what is out of range); code checks that they are there and the server sends them as the reply. Without a card it returns a short plain summary and the coach answers. (Changed on 2026-12-26: the coach lost the rules in the retelling.)

Numbers still come from code, and a plan still reaches the lifter only as a card they accept.

**Cost rules**
- Prompt cache on both agents: a breakpoint after the fixed prompt, plus automatic caching for the growing tail of a tool loop. Prompts and tool lists are byte-stable; date, tone and facts come after the breakpoint. 5-minute lifetime.
- Tools the model asks for in one step run side by side, and their results go back in one message.
- Bounds: 8 steps for the coach, 12 for the planner, one planner run per turn (a second only after a failed one). `max_tokens` is a safety stop, not a saving.
- No batch API, no compaction, no managed agents: turns are short and someone is waiting.

**What it should cost** (list prices per million tokens: Haiku $0.10 in, $0.50 out; Sonnet $2 in, $10 out, cache read $0.10): a chat turn well under a cent, a plan about 10 to 20 cents. An estimate until measured.

**Usage and limit**
- Every request's tokens (input, cache write, cache read, output) are priced by code in `core` and stored per user, model and turn, also when the lifter interrupts or the turn fails.
- Monthly limit, default $50, editable. At the limit a new turn is refused with a clear message and a way to raise it. The answer never gets quietly worse to save money. Calendar month, UTC.
- The numbers are our estimate. The hard stop is the spend limit in the Claude Console, and the setup steps say so.

## Edge cases
- `stop_reason`: `refusal`, `max_tokens`, `pause_turn` or an unknown one must end in a sentence the lifter understands, never an empty bubble. Tools run only on `tool_use`.
- The planner fails, times out or hits its bound: the coach gets an error result and says so. No half card.
- The planner takes longer than the chat's 110 s today: the turn needs more time, the stream needs a sign of life so neither the proxy nor the clients drop it, and the runtime's own limit must allow it.
- Interrupt during planner work: the request stops, the tokens used so far are counted, and a proposal that was already saved behaves as today.
- Wrong key, no credit, rate limit, overload: the existing messages, with the provider's short reason.
- Stored model and address are ignored for Claude: the key goes to Anthropic's own address only.
- Two providers saved: the one chosen in the chat answers; without a choice, or when its key is gone, the newest, as today. Changing the limit must not change which is newest. The app never switches by itself, also not at the limit or after an error: one provider costs money, the other sees the data.

## Data
New tables for usage and for the limit, RLS on. The lifter reads their own usage and sets their own limit through functions; only the server writes usage. Both go with the account. No message text, tool result or key in them.

## Way back
Removing the provider entry and redeploying the previous functions restores today's behaviour. The migration only adds, so it can stay.

## Proof
- P1. Tests with recorded streams: tool loop, thinking blocks passed back unchanged, planner round trip, refusal, cut-off, interrupt, pricing, limit.
- P2. Stable prefix: two turns, different day, tone and facts, give byte-identical tools and fixed prompt up to the breakpoint, for both agents.
- P3. A fake key against the real API: clean 401 and the existing "refused this key" message.
- P4. Pictures of the settings on web and phone.
- P5. With a real key, only after the user's yes: first plan, plan change, plain question, plateau. Shows cache reads, cost per turn, time to first text and answer quality; effort `low` against `medium` for the coach. Ceiling $2.

## Out of scope
A model picker for Claude, other Claude models, Batch, web search, moving the other providers to a two-agent setup, a sign-in with a Claude subscription.
