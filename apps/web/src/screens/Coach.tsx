import { useEffect, useRef } from "react";
import { snippet, type ChatItem } from "@barpath/core";
import { useCoachChat } from "../lib/useCoachChat";
import { ChangeCard } from "../ui/ChangeCard";
import { ChatBubble, TypingBubble, WorkingBubble } from "../ui/ChatBubble";
import "./coach.css";

const TOOL_LABEL: Record<string, string> = {
  get_history: "Reading your history",
  get_prs: "Checking your records",
  get_plan: "Reading your plan",
  get_gym: "Checking your gym",
  get_profile: "Reading your profile",
  search_exercises: "Searching exercises",
  propose_plan_change: "Drafting a plan change",
  save_note: "Saving a note",
  update_profile: "Updating your profile",
};

/** Chat with the coach. Replies stream in as separate bubbles; plan changes arrive as cards you accept or reject. */
export function Coach({ signedIn }: { signedIn: boolean }) {
  if (!signedIn) {
    return (
      <div className="empty">
        <p>Sign in with Google to talk to the coach.</p>
      </div>
    );
  }
  return <CoachChat />;
}

function CoachChat() {
  const chat = useCoachChat();
  const { items: messages, bubbles, pending: queued, replying } = chat;
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, bubbles, chat.typing, chat.tool, chat.changes, queued]);

  const reply = (m: ChatItem) => {
    chat.chat.startReply(m);
    input.current?.focus();
  };
  const quoteOf = (replyTo?: string) => (replyTo ? messages.find((m) => m.id === replyTo)?.content : undefined);
  const quotedByQueue = quoteOf(queued?.replyTo);

  return (
    <div className="coach">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>Coach</span>
          </p>
          <h1 className="title">Ask your coach</h1>
        </div>
        {messages.length > 0 && (
          <button className="btn" onClick={() => void chat.chat.clear()} disabled={chat.busy}>
            Clear chat
          </button>
        )}
      </header>

      <p className="sr-only" aria-live="polite">
        {chat.said}
      </p>
      <div className="chat">
        {messages.length === 0 && !chat.busy && (
          <p className="muted chat-empty">
            Ask about your next session, a load for today, or how to move your bench. The coach reads your history, records and plan, and never changes a plan without your OK.
          </p>
        )}
        {messages.map((m, i) =>
          m.options && i === messages.length - 1 && !chat.busy ? (
            <div key={m.id} className="ask">
              <p className="ask-question">{m.content}</p>
              <div className="tiles">
                {m.options.map((o) => (
                  <button key={o} className="tile" onClick={() => chat.submit(o)}>
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ChatBubble key={m.id} message={m} quote={quoteOf(m.replyTo)} onReply={m.id.startsWith("local-") ? undefined : () => reply(m)} onRetry={m.unsent && !chat.busy ? () => chat.chat.retry(m.id) : undefined} />
          ),
        )}
        {bubbles.map((b, i) => (
          <ChatBubble key={`live-${i}`} message={{ role: "assistant", content: b }} />
        ))}
        {chat.typing && (chat.tool ? <WorkingBubble label={TOOL_LABEL[chat.tool] ?? "Working it out"} /> : <TypingBubble />)}
        {queued && <ChatBubble message={{ role: "user", content: queued.text }} quote={quotedByQueue} />}
        {chat.changes.map((c) => (
          <ChangeCard key={c.id} change={c} onDone={() => void chat.chat.load()} />
        ))}
        <div ref={end} />
      </div>

      {chat.error && (
        <p className="alert" role="alert">
          {chat.error}
        </p>
      )}

      <div className="chat-compose">
        {replying && (
          <p className="reply-chip">
            <span className="reply-text">Replying to: {snippet(replying.content)}</span>
            <button type="button" className="reply-close" aria-label="Cancel reply" onClick={() => chat.chat.cancelReply()}>
              ×
            </button>
          </p>
        )}
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            chat.submit();
          }}
        >
          <textarea
            ref={input}
            value={chat.draft}
            rows={2}
            maxLength={2000}
            placeholder="Message your coach"
            aria-label="Message your coach"
            onChange={(e) => chat.setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                chat.submit();
              }
            }}
          />
          <button className="btn primary" type="submit" disabled={!chat.draft.trim() || queued !== null}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
