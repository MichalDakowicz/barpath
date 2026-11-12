import { interruptedReply, splitBubbles, streamBubbles, coachEventMessage, type ChatMessage, type CoachChange } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { coach } from "./coach";

/** How long the typing dots show before the next bubble of a reply appears. */
const REVEAL_MS = 700;

/** The reply being streamed: all text so far and how many of its bubbles are on screen. */
interface Live {
  raw: string;
  shown: number;
  ended: boolean;
}

/** A message sent while the coach was still talking; it goes out once the coach's sentence is done. */
interface Pending {
  text: string;
  replyTo?: string;
  from: number;
  typed: boolean;
}

const count = (raw: string) => {
  const { done, open } = streamBubbles(raw);
  return done.length + (open ? 1 : 0);
};

let localId = 0;
const local = (role: ChatMessage["role"], content: string, replyTo?: string): ChatMessage => ({
  id: `local-${++localId}`,
  role,
  content,
  at: new Date().toISOString(),
  ...(replyTo ? { replyTo } : {}),
});

/** The coach chat: saved messages, the reply as it streams in bubbles, interrupting it and replying to a message. */
export function useCoachChat(signedIn: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [changes, setChanges] = useState<CoachChange[]>([]);
  const [draft, setDraft] = useState("");
  const [replying, setReplying] = useState<ChatMessage | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const abort = useRef<AbortController | null>(null);

  const fetchAll = useCallback(() => Promise.all([coach.history(), coach.changes()]), []);
  const load = useCallback(async () => {
    try {
      const [m, c] = await fetchAll();
      setMessages(m);
      setChanges(c);
    } catch {
      setError("Couldn't load your chat. Check your connection and reload.");
    }
  }, [fetchAll]);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  /** Swaps the streamed reply for what the server saved, in one render. False when another turn took over. */
  const settle = useCallback(
    async (id: number) => {
      try {
        const [m, c] = await fetchAll();
        if (id !== turn.current) return false;
        setMessages(m);
        setChanges(c);
      } catch {
        if (id !== turn.current) return false;
        setError("Couldn't load your chat. Check your connection and reload.");
      }
      setLive(null);
      setTool(null);
      return true;
    },
    [fetchAll],
  );

  const start = useCallback(
    async (text: string, opts: { replyTo?: string; partial?: string; typed?: boolean } = {}) => {
      const id = ++turn.current;
      const ac = new AbortController();
      abort.current = ac;
      setError(null);
      setTool(null);
      setLive({ raw: "", shown: 0, ended: false });
      setMessages((m) => [...m, local("user", text, opts.replyTo)]);
      let failed = false;
      await coach.send(
        text,
        (e) => {
          if (id !== turn.current) return;
          if (e.type === "text") {
            setTool(null);
            setLive((l) => l && { ...l, raw: l.raw + e.delta });
          } else if (e.type === "tool") setTool(e.name);
          else if (e.type === "error") {
            failed = true;
            setError(coachEventMessage(e));
          }
        },
        { signal: ac.signal, replyTo: opts.replyTo, partial: opts.partial },
      );
      if (id !== turn.current) return;
      if (failed) {
        if (opts.typed) setDraft(text);
        await settle(id);
      } else setLive((l) => l && { ...l, ended: true });
    },
    [settle],
  );

  // Bubbles appear one at a time: the typing dots show while the next one waits.
  const total = live ? count(live.raw) : 0;
  const shown = live?.shown ?? 0;
  const streaming = live !== null;
  useEffect(() => {
    if (!streaming || shown >= total) return;
    const t = setTimeout(() => setLive((l) => l && { ...l, shown: l.shown + 1 }), shown === 0 ? 0 : REVEAL_MS);
    return () => clearTimeout(t);
  }, [streaming, shown, total]);

  // The whole reply is in and on screen: show what the server saved.
  const drained = live?.ended === true && shown >= total;
  useEffect(() => {
    if (drained && !pending) void settle(turn.current);
  }, [drained, pending, settle]);

  // A message sent over the coach: wait for the end of its sentence, stop the stream, then send.
  useEffect(() => {
    if (!pending) return;
    const id = turn.current;
    if (!live || live.ended) {
      // Nothing is streaming any more (the reply finished or failed): no cut needed.
      setPending(null);
      void (live ? settle(id) : Promise.resolve(true)).then((ok) => {
        if (ok) void start(pending.text, { replyTo: pending.replyTo, typed: pending.typed });
      });
      return;
    }
    const kept = interruptedReply(live.raw, live.shown, pending.from);
    if (kept === null) return;
    abort.current?.abort();
    setPending(null);
    setMessages((m) => [...m, ...splitBubbles(kept).map((b) => local("assistant", b))]);
    void start(pending.text, { replyTo: pending.replyTo, partial: kept, typed: pending.typed });
  }, [pending, live, settle, start]);

  const submit = useCallback(
    (answer?: string) => {
      const text = (answer ?? draft).trim();
      if (!text || pending) return;
      const typed = answer === undefined;
      const replyTo = typed ? replying?.id : undefined;
      if (live) {
        const { done, open } = streamBubbles(live.raw);
        const onOpen = live.shown > done.length && live.shown === done.length + (open ? 1 : 0);
        setPending({ text, replyTo, from: onOpen ? open.length : 0, typed });
      } else void start(text, { replyTo, typed });
      if (typed) setDraft("");
      setReplying(null);
    },
    [draft, replying, live, pending, start],
  );

  const clear = useCallback(async () => {
    try {
      await coach.clear();
      setMessages([]);
      setReplying(null);
    } catch {
      setError("Couldn't clear the chat.");
    }
  }, []);

  const { done, open } = streamBubbles(live?.raw ?? "");
  const bubbles = (open ? [...done, open] : done).slice(0, shown);

  return {
    messages,
    changes,
    draft,
    setDraft,
    replying,
    setReplying,
    error,
    busy: live !== null,
    queued: pending,
    bubbles,
    typing: live !== null && !drained && live.shown >= total,
    tool,
    submit,
    clear,
    reload: load,
  };
}
