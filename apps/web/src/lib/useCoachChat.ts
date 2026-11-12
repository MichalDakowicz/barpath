import { coachEventMessage, interruptedReply, SAVING_TOOLS, splitBubbles, type CoachChange } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { bubbleCount, lastReply, local, readOfOpen, visibleBubbles, type ChatItem, type Live, type Pending } from "./chatTurn";
import { coach } from "./coach";

/** How long the typing dots show before the next bubble of a reply appears. */
const REVEAL_MS = 700;
const LOAD_FAILED = "Couldn't load your chat. Check your connection and reload.";

/** The coach chat: saved messages, the reply as it streams in bubbles, interrupting it and replying to a message. */
export function useCoachChat(signedIn: boolean) {
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [changes, setChanges] = useState<CoachChange[]>([]);
  const [draft, setDraft] = useState("");
  const [replying, setReplying] = useState<ChatItem | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const turn = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const liveNow = useRef<Live | null>(null);
  liveNow.current = live;

  const fetchAll = useCallback(() => Promise.all([coach.history(), coach.changes()]), []);
  const load = useCallback(async () => {
    try {
      const [m, c] = await fetchAll();
      setMessages(m);
      setChanges(c);
    } catch {
      setError(LOAD_FAILED);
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
        setMessages((prev) => [...m, ...prev.filter((x) => x.unsent)]);
        setChanges(c);
        setSaid(lastReply(m));
      } catch {
        if (id !== turn.current) return false;
        setError(LOAD_FAILED);
      }
      setLive(null);
      setTool(null);
      return true;
    },
    [fetchAll],
  );

  const start = useCallback(async (text: string, opts: { replyTo?: string; partial?: string } = {}) => {
    const id = ++turn.current;
    const ac = new AbortController();
    abort.current = ac;
    const mine = local("user", text, opts.replyTo);
    setError(null);
    setTool(null);
    setLive({ raw: "", shown: 0, ended: false, accepted: false });
    setMessages((m) => [...m, mine]);
    let failed = false;
    let accepted = false;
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
      {
        signal: ac.signal,
        replyTo: opts.replyTo,
        partial: opts.partial,
        onAccepted: () => {
          accepted = true;
          if (id === turn.current) setLive((l) => l && { ...l, accepted: true });
        },
      },
    );
    if (id !== turn.current) return;
    if (!failed) return setLive((l) => l && { ...l, ended: true });
    // Nothing the lifter saw or typed is lost: the bubbles shown so far stay, and a message the
    // server never took stays in the thread to retry. Nothing is reloaded over them.
    const seen = liveNow.current ? visibleBubbles(liveNow.current.raw, liveNow.current.shown) : [];
    setMessages((m) => [...m.map((x) => (x.id === mine.id && !accepted ? { ...x, unsent: opts } : x)), ...seen.map((b) => local("assistant", b))]);
    setLive(null);
    setTool(null);
  }, []);

  // Bubbles appear one at a time: the typing dots show while the next one waits.
  const total = live ? bubbleCount(live.raw) : 0;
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

  // A message sent over the coach: once the server has the first one and its sentence is done (and no
  // tool that saves data is running), stop the stream and send the new one with what was seen.
  useEffect(() => {
    if (!pending) return;
    const id = turn.current;
    if (!live || live.ended) {
      // Nothing is streaming any more (the reply finished or failed): no cut needed.
      setPending(null);
      void (live ? settle(id) : Promise.resolve(true)).then((ok) => {
        if (ok) void start(pending.text, { replyTo: pending.replyTo });
      });
      return;
    }
    if (!live.accepted) return;
    const kept = interruptedReply(live.raw, live.shown, pending.from, tool !== null && SAVING_TOOLS.includes(tool));
    if (kept === null) return;
    abort.current?.abort();
    setPending(null);
    setMessages((m) => [...m, ...splitBubbles(kept).map((b) => local("assistant", b))]);
    void start(pending.text, { replyTo: pending.replyTo, partial: kept });
  }, [pending, live, tool, settle, start]);

  const submit = useCallback(
    (answer?: string) => {
      const text = (answer ?? draft).trim();
      if (!text || pending) return;
      const replyTo = answer === undefined ? replying?.id : undefined;
      if (live) setPending({ text, replyTo, from: readOfOpen(live) });
      else void start(text, { replyTo });
      if (answer === undefined) setDraft("");
      setReplying(null);
    },
    [draft, replying, live, pending, start],
  );

  const retry = useCallback(
    (id: string) => {
      const m = messages.find((x) => x.id === id);
      if (!m?.unsent || live) return;
      setMessages((all) => all.filter((x) => x.id !== id));
      void start(m.content, m.unsent);
    },
    [messages, live, start],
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

  return {
    messages,
    changes,
    draft,
    setDraft,
    replying,
    setReplying,
    error,
    said,
    busy: live !== null,
    queued: pending,
    bubbles: live ? visibleBubbles(live.raw, shown) : [],
    typing: live !== null && !drained && shown >= total,
    tool,
    submit,
    retry,
    clear,
    reload: load,
  };
}
