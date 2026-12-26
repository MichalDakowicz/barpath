# Coach chat: look, feel and blocks in the conversation

**The user asked for (2026-12-26):** a much better look and feel of the coach chat, and plan blocks that are part of the conversation, in the manner of Google's A2UI: the agent names a component cheaply, the app draws it.

## Today
Every message is the same outlined box. All plan cards hang below the last message, far from the answer they belong to. The charts, barbells and plan views the apps already have never appear in the chat.

## Direction (mockup shown in the chat)
- **The coach has no box.** Its text sits on the background with a small "C" at the start of a turn. The lifter's message is a solid dark (light in dark mode) bubble on the right. Boxes are kept for things that hold data.
- **Blocks sit in the turn** that brought them, under the text they belong to, on the same left edge.
- **One composer:** field, provider switch and a round send button in one frame that stays at the bottom. Compact header with Clear. Day dividers. An empty chat offers three or four openers taken from the lifter's own state.
- A new bubble or block comes in with a short, calm movement; none with reduced motion. The view follows the answer only when the lifter is at the bottom, otherwise a "new message" button appears.
- Everything from `apps/web/src/styles.css`: same type, colours, outlines. The tilted sticker only for a real gain or PR.

## Blocks: our own small A2UI
The model calls one tool, `show`, with a component name and ids: about 40 tokens. The server checks it, fills in the numbers from the lifter's data with the lifter's rights, and the app draws it with components it already has. The model never sends numbers, markup or colours, so a block cannot show an invented figure, and it works with every provider.

| Component | The model sends | It draws |
|---|---|---|
| `lift_trend` | exercise, weeks | estimated max now, change, line |
| `bar_load` | exercise, weight, sets, reps | loaded barbell, plates per side |
| `session` | session of the active plan | today's exercises with sets and loads |
| `volume` | days | hard sets per muscle against their range |

The plan proposal is a block too: name, cycle strip, a tab per training day, sets and loads, Accept and Reject. After the choice it folds to one line with Undo. A change to a plan shows only what changes.

**Why not A2UI itself:** no official React Native renderer was found, and the phone is the main app. Its general layout format also costs more tokens than a component name. The idea is the same; a renderer could be added later over the same data.

## Rules
- Stored with the message, as a snapshot of the data: an old chat shows what was true then, also offline.
- An app that does not know a component shows its one-line text. Old app builds ignore blocks and lose nothing, because the coach's text stands on its own.
- At most two blocks a turn. A block never replaces the answer in words.
- Suggested replies: up to three short ones under the last turn, gone once the lifter writes.
- Screen readers get a sentence for each block. 360 px without sideways scroll.

## Slices
1. Look and attachment, web and phone. No server change: a plan card finds its turn by time.
2. `show` tool, storage and the four components.

## Proof
- P1. Films, web and phone emulator: a question with an answer streaming in; a plan proposal accepted, folded, undone; interrupt; provider switch.
- P2. Pictures light and dark, desktop, phone, 360 px: long chat, empty chat, error, limit reached, four providers, long exercise names.
- P3. Tests: card in the right turn, also after a reload and with two proposals; unknown component; numbers come from data and not from the model; two blocks at most; another lifter's session refused.
- P4. An older app build reads a chat with blocks without error.
- P5. Cost of a turn with a block, measured in the paid check.
