import type { ChatMessage } from "@barpath/core";

/** The first 80 characters of a message, for a quote. */
export const snippet = (text: string): string => (text.length > 80 ? `${text.slice(0, 80).trimEnd()}…` : text);

/** One chat bubble, with the message it quotes above it and a reply button beside it. */
export function ChatBubble({ message, quote, onReply }: { message: Pick<ChatMessage, "role" | "content">; quote?: string; onReply?: () => void }) {
  return (
    <div className={`msg ${message.role}`}>
      {quote && <p className="quote">{snippet(quote)}</p>}
      <div className="msg-row">
        <p className={`bubble ${message.role}`}>{message.content}</p>
        {onReply && (
          <button className="reply-btn" type="button" aria-label="Reply to this message" title="Reply" onClick={onReply}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

/** The coach is typing: three dots. */
export function TypingBubble() {
  return (
    <div className="msg assistant">
      <p className="bubble assistant typing" role="status" aria-label="Coach is typing">
        <span />
        <span />
        <span />
      </p>
    </div>
  );
}
