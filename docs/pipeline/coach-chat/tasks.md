---
status: done
---
# Coach chat: look, feel and blocks
## Now
Nothing runs. Finished on 2026-12-26. Leftovers are in `../later.md`.

Merged and live: 1 `a80e0af` (#82), 2 `60f56e2` (#86, migration `20261227120000_chat_blocks.sql`), 3 `7141167` (#87), 5 `e46f55a` (#88), 6 `3645e5f` (#89, functions only). Phone build: `e46f55a`, passed on the emulator.
Way back on the server: `volumes/functions-backup-20261226-204718`.
With real Claude (after 5): 1 wrong number in about 440 over 39 answers, weekdays right. The block choice of 6 is right for all 97 real turns on file; it was not run with a real key again.
## Slices
- [x] 1. Look and attachment, web and phone; covers P1, P2, first part of P3
- [x] 2. `show` tool, storage (migration) and four components; covers P3, P4, P5; after 1 and the Claude engine
- [x] 3. Blocks come on plain questions, by code; true weekdays; the plan's words match the app's weeks
- [x] 4. Phone build and the whole pass on the emulator
- [x] 5. The coach's numbers come ready from code, no Markdown marks
- [x] 6. The block follows the question
