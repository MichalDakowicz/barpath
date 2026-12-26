import { snippet, type ChatItem } from "@barpath/core";
import { memo, type ReactNode } from "react";
import { useWaited } from "../lib/useWaited";

/** A coach row: the "C" at the start of a turn, then everything on one left edge. */
export function CoachRow({ lead, enter, children }: { lead: boolean; enter?: boolean; children: ReactNode }) {
  return (
    <div className={`coach-row${lead ? " first" : ""}${enter ? " enter" : ""}`}>
      {lead && (
        <span className="coach-mark" role="img" aria-label="Coach">
          C
        </span>
      )}
      <div className="coach-body">{children}</div>
    </div>
  );
}

interface Props {
  item: Pick<ChatItem, "id" | "role" | "content" | "interrupted" | "unsent">;
  quote?: string;
  lead: boolean;
  enter: boolean;
  onReply?: (id: string) => void;
  /** Sends a message the server never took once more. */
  onRetry?: (id: string) => void;
}

/** One message: the coach's as plain text, the lifter's as a solid bubble on the right. */
export const ChatBubble = memo(function ChatBubble({ item, quote, lead, enter, onReply, onRetry }: Props) {
  const mine = item.role === "user";
  const body = (
    <div className={`msg ${mine ? "mine" : "theirs"}`}>
      <div className="msg-text">
        {quote && (
          <blockquote className="quote">
            <span className="sr-only">In reply to: </span>
            {snippet(quote)}
          </blockquote>
        )}
        <p>
          {mine && <span className="sr-only">You: </span>}
          {item.content}
        </p>
      </div>
      {onReply && (
        <button className="reply-btn" type="button" aria-label="Reply to this message" title="Reply" onClick={() => onReply(item.id)}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z" />
          </svg>
        </button>
      )}
      {item.interrupted && <p className="msg-note">Interrupted</p>}
      {item.unsent && (
        <p className="msg-note">
          Not sent
          {onRetry && (
            <button className="text-btn" type="button" onClick={() => onRetry(item.id)}>
              Retry
            </button>
          )}
        </p>
      )}
    </div>
  );
  if (mine) return <div className={`my-row${enter ? " enter" : ""}`}>{body}</div>;
  return (
    <CoachRow lead={lead} enter={enter}>
      {body}
    </CoachRow>
  );
});

/** The coach is typing, or busy with what `label` says. */
export function Typing({ label }: { label: string | null }) {
  const waited = useWaited();
  return (
    <p className="typing" role="status">
      {label ? <span>{label}</span> : <span className="sr-only">Coach is typing</span>}
      {waited && (
        <span className="waited" aria-hidden="true">
          {waited}
        </span>
      )}
      <span className="dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </p>
  );
}
