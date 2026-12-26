import { changeName, changeRefusal, chatOpeners, openChanges } from "@barpath/core";
import { useCallback, useRef } from "react";
import { usePlans } from "../lib/plans";
import { useSets } from "../lib/store";
import { useCoachChat } from "../lib/useCoachChat";
import { useFollow } from "../lib/useFollow";
import { useKeyboardInset } from "../lib/useKeyboardInset";
import { useOutOfView } from "../lib/useOutOfView";
import { changeCardId } from "../ui/ChangeCard";
import { ChatChips } from "../ui/ChatChips";
import { ChatRows } from "../ui/ChatRows";
import { Composer } from "../ui/Composer";
import "./coach.css";

/** Chat with the coach. Replies stream in; a plan the coach puts forward is a card in the turn that brought it. */
export function Coach({ userId }: { userId: string | undefined }) {
  if (!userId) {
    return (
      <div className="empty">
        <p>Sign in with Google to talk to the coach.</p>
      </div>
    );
  }
  return <CoachChat userId={userId} />;
}

function CoachChat({ userId }: { userId: string }) {
  const chat = useCoachChat(userId);
  const { chat: control, rows, items, submit, empty } = chat;
  const plans = usePlans();
  const sets = useSets();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const last = rows.at(-1);
  const { unseen, toEnd } = useFollow(box, empty ? "" : `${rows.length} ${last?.key} ${chat.live?.raw.length ?? 0}`);
  useKeyboardInset(box);

  const open = openChanges(rows).filter((c) => changeRefusal(c, plans) === null);
  const away = useOutOfView(open.map((c) => changeCardId(c.id)));
  const waiting = open.find((c) => changeCardId(c.id) === away?.id);

  const send = useCallback(
    (text?: string) => {
      submit(text);
      toEnd();
    },
    [submit, toEnd],
  );
  const reply = useCallback(
    (id: string) => {
      const item = control.getState().items.find((m) => m.id === id);
      if (item) control.startReply(item);
      input.current?.focus();
    },
    [control],
  );
  const decided = useCallback(() => void control.refreshChanges(), [control]);

  return (
    <div className="coach" ref={box}>
      <header className="coach-head">
        <h1>Coach</h1>
        {items.length > 0 && (
          <button className="text-btn" type="button" disabled={chat.busy} onClick={() => window.confirm("Clear this chat? Your plans, sets and records stay.") && void control.clear()}>
            Clear
          </button>
        )}
      </header>

      <p className="sr-only" aria-live="polite">
        {chat.said}
      </p>
      <div className="chat">
        <ChatRows rows={rows} onPick={send} onReply={reply} onRetry={control.retry} onRecover={control.recover} onDecided={decided} />
        {chat.loading && <p className="chat-loading">Loading your chat…</p>}
        {empty && (
          <div className="chat-empty">
            <h2>What are we working on?</h2>
            <p>The coach reads your sets, records and plan, and changes nothing in your plan without your OK.</p>
            <ChatChips label="Ways to start" texts={chatOpeners({ plan: plans.find((p) => p.active), sets })} strong onPick={send} />
          </div>
        )}
      </div>

      <div className="coach-foot">
        {unseen && (
          <button className="new-below" type="button" onClick={toEnd}>
            New message ↓
          </button>
        )}
        {waiting && away && (
          <button
            className="plan-waits"
            type="button"
            onClick={() => {
              const card = document.getElementById(away.id);
              card?.scrollIntoView({ block: "center" });
              card?.focus({ preventScroll: true });
            }}
          >
            <span>Waiting for you: {changeName(waiting)}</span>
            <span aria-hidden="true">{away.up ? "↑" : "↓"}</span>
          </button>
        )}
        <Composer
          input={input}
          draft={chat.draft}
          onDraft={chat.setDraft}
          onSend={send}
          blocked={chat.pending !== null}
          replying={chat.replying}
          onCancelReply={control.cancelReply}
          who={chat.who}
          onWho={chat.choose}
        />
      </div>
    </div>
  );
}
