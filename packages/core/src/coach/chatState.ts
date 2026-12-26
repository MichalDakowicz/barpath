import type { PlacedBlock } from "./chatBlocks";
import type { ChatMessage, CoachChange, CoachEvent } from "./client";
import { bubbleCount, visibleBubbles, type ChatItem, type Live, type Pending } from "./turn";

/** The part of the coach client the chat needs. */
export interface ChatClient {
  history(): Promise<ChatMessage[]>;
  changes(): Promise<CoachChange[]>;
  clear(): Promise<void>;
  send(message: string, onEvent: (e: CoachEvent) => void, opts?: { provider?: string; signal?: AbortSignal; replyTo?: string; partial?: string; blocks?: readonly PlacedBlock[]; onAccepted?: () => void }): Promise<void>;
}

/** Everything a screen shows. Each change makes a new object. */
export interface ChatState {
  /** The saved chat has been read, so no messages means there are none. */
  loaded: boolean;
  items: ChatItem[];
  changes: readonly CoachChange[];
  live: Live | null;
  pending: Pending | null;
  replying: ChatItem | null;
  tool: string | null;
  error: string | null;
  /** What changed about who answers, until the next message. */
  notice: string | null;
  /** The connection is gone, but the server still works on the last message and will save the answer. */
  waiting: boolean;
  /** What Retry does about the error or the notice: ask the last message again, load the chat again, or nothing. */
  retry: "send" | "load" | null;
  /** Proposals that came in while the lifter was here, by id. */
  fresh: readonly string[];
  /** What the coach said in its last reply, for a screen reader. */
  said: string;
}

/** What a screen needs on top of the state: the bubbles of the reply on screen, whether the dots show, and whether it is a new chat or not read yet. */
export function chatView(s: ChatState) {
  const total = s.live ? bubbleCount(s.live.raw) : 0;
  const shown = s.live?.shown ?? 0;
  const drained = s.live?.ended === true && shown >= total;
  const busy = s.live !== null || s.waiting;
  const blank = !busy && !s.pending && s.items.length === 0;
  return { busy, empty: blank && s.loaded, loading: blank && !s.loaded && s.error === null, bubbles: s.live ? visibleBubbles(s.live.raw, shown) : [], typing: s.live !== null && !drained && shown >= total };
}
