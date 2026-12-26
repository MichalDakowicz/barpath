import { snippet, type ChatItem, type ProviderState } from "@barpath/core";
import { useLayoutEffect, type RefObject } from "react";
import { Pills } from "./Pills";

interface Props {
  input: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  /** A message already waits for its turn. */
  blocked: boolean;
  replying: ChatItem | null;
  onCancelReply: () => void;
  who: ProviderState;
  onWho: (id: string) => void;
}

/** Where the lifter writes: the field, who answers and the send button in one frame. */
export function Composer({ input, draft, onDraft, onSend, blocked, replying, onCancelReply, who, onWho }: Props) {
  const choice = who.options.length > 1;
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, input, choice]);

  return (
    <form
      className={choice ? "composer" : "composer short"}
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      {replying && (
        <p className="reply-chip">
          <span>Replying to: {snippet(replying.content)}</span>
          <button type="button" aria-label="Cancel reply" onClick={onCancelReply}>
            ×
          </button>
        </p>
      )}
      <textarea
        ref={input}
        value={draft}
        rows={1}
        maxLength={2000}
        placeholder="Message your coach"
        aria-label="Message your coach"
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
      />
      <div className="composer-bar">
        {choice && <Pills label="Who answers" options={who.options} value={who.active ?? ""} onChange={onWho} />}
        <button className="send" type="submit" aria-label="Send" disabled={!draft.trim() || blocked}>
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
            <path d="M8 14V3M3 8l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </form>
  );
}
