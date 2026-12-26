import { streamBubbles } from "./bubbles";
import type { ChatMessage } from "./client";

/** A chat message on screen. `unsent` is a lifter message the server never took, kept so it can be retried. */
export type ChatItem = ChatMessage & {
  unsent?: { replyTo?: string; partial?: string; provider?: string };
  /** The lifter has just written it: it comes in with a movement. */
  enter?: boolean;
};

/** The reply being streamed: all text so far, how many bubbles are on screen, and whether the server took the message. */
export interface Live {
  raw: string;
  shown: number;
  ended: boolean;
  accepted: boolean;
}

/** A message sent over the coach; it goes out once the coach has finished its sentence. */
export interface Pending {
  text: string;
  replyTo?: string;
  provider?: string;
  from: number;
}

/** How many bubbles the streamed text has so far. */
export const bubbleCount = (raw: string): number => {
  const { done, open } = streamBubbles(raw);
  return done.length + (open ? 1 : 0);
};

/** The bubbles of a streamed reply that are on screen. */
export const visibleBubbles = (raw: string, shown: number): string[] => {
  const { done, open } = streamBubbles(raw);
  return (open ? [...done, open] : done).slice(0, shown);
};

/** How much of the last bubble on screen the lifter has read, if it is still being written. */
export const readOfOpen = (live: Live): number => {
  const { done, open } = streamBubbles(live.raw);
  return open && live.shown === done.length + 1 ? open.length : 0;
};

const LOCAL = "local-";
/** Whether the item was made on this device and not loaded from the server. */
export const isLocal = (m: Pick<ChatItem, "id">): boolean => m.id.startsWith(LOCAL);

let localId = 0;
export const local = (role: ChatMessage["role"], content: string, replyTo?: string): ChatItem => ({
  id: `${LOCAL}${++localId}`,
  role,
  content,
  at: new Date().toISOString(),
  ...(replyTo ? { replyTo } : {}),
});

/** What the coach said since the lifter last wrote, for a screen reader. */
export const lastReply = (messages: ChatMessage[]): string => {
  const out: string[] = [];
  for (let i = messages.length - 1; i >= 0 && messages[i]!.role === "assistant"; i--) out.unshift(messages[i]!.content);
  return out.join(" ");
};

/** The first 80 characters of a message, for a quote. */
export const snippet = (text: string): string => (text.length > 80 ? `${text.slice(0, 80).trimEnd()}…` : text);

/** Index of the last item that passes, or -1. */
export function lastIndex<T>(list: readonly T[], test: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i]!)) return i;
  return -1;
}
