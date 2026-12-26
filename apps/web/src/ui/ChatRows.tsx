import type { ChatRow } from "@barpath/core";
import { useState } from "react";
import { ChangeCard } from "./ChangeCard";
import { ChatBlock } from "./ChatBlock";
import { ChatBubble, CoachRow, Typing } from "./ChatBubble";
import { ChatChips } from "./ChatChips";

interface Props {
  rows: readonly ChatRow[];
  onPick: (text: string) => void;
  onReply: (id: string) => void;
  onRetry: (id: string) => void;
  onRecover: () => void;
  onDecided: () => void;
}

/** The thread, row by row. */
export function ChatRows({ rows, onPick, onReply, onRetry, onRecover, onDecided }: Props) {
  return rows.map((r) => {
    switch (r.kind) {
      case "day":
        return (
          <h2 key={r.key} className="chat-day">
            {r.label}
          </h2>
        );
      case "message":
        return <ChatBubble key={r.key} item={r.item} quote={r.quote} lead={r.lead} enter={r.enter} onReply={r.item.id.startsWith("local-") ? undefined : onReply} onRetry={r.retry ? onRetry : undefined} />;
      case "live":
        return (
          <CoachRow key={r.key} lead={r.lead} enter>
            <div className="msg theirs">
              <div className="msg-text">
                <p>{r.text}</p>
              </div>
            </div>
          </CoachRow>
        );
      case "typing":
        return (
          <CoachRow key={r.key} lead={r.lead}>
            <Typing label={r.label} />
          </CoachRow>
        );
      case "question":
        return (
          <CoachRow key={r.key} lead={r.lead}>
            <p className="ask-question">{r.item.content}</p>
            <ChatChips label="Answers" texts={r.item.options ?? []} strong onPick={onPick} />
          </CoachRow>
        );
      case "block":
        return (
          <CoachRow key={r.key} lead={false} enter={r.enter}>
            <ChatBlock block={r.block} />
          </CoachRow>
        );
      case "change":
        return (
          <CoachRow key={r.key} lead={r.lead} enter={r.enter}>
            <ChangeCard change={r.change} onDone={onDecided} />
          </CoachRow>
        );
      case "earlier":
        return <Earlier key={r.key} changes={r.changes} onDecided={onDecided} />;
      case "note":
        return (
          <CoachRow key={r.key} lead={false}>
            <div className="chat-note" role="status">
              <p>{r.text}</p>
              {r.retry && (
                <button className="text-btn" type="button" onClick={onRecover}>
                  Retry
                </button>
              )}
            </div>
          </CoachRow>
        );
      case "error":
        return (
          <CoachRow key={r.key} lead={false}>
            <div className="chat-error" role="alert">
              <p>{r.text}</p>
              {r.retry && (
                <button className="btn" type="button" onClick={onRecover}>
                  Retry
                </button>
              )}
            </div>
          </CoachRow>
        );
      case "replies":
        return (
          <CoachRow key={r.key} lead={false}>
            <ChatChips label="Suggested replies" texts={r.replies} onPick={onPick} />
          </CoachRow>
        );
    }
  });
}

/** Changes from before this chat, closed until asked for. */
function Earlier({ changes, onDecided }: { changes: Extract<ChatRow, { kind: "earlier" }>["changes"]; onDecided: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="earlier">
      <button type="button" className="text-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {changes.length === 1 ? "1 earlier change" : `${changes.length} earlier changes`}
      </button>
      {open && changes.map((c) => <ChangeCard key={c.id} change={c} onDone={onDecided} />)}
    </div>
  );
}
