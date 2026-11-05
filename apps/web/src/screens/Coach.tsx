import { coachEventMessage, type ChatMessage, type CoachChange } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { coach } from "../lib/coach";
import { ChangeCard } from "../ui/ChangeCard";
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
const working = (tool: string) => TOOL_LABEL[tool] ?? "Working it out";

/** Chat with the coach. Replies stream in; plan changes arrive as cards you accept or reject. */
export function Coach({ signedIn }: { signedIn: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [changes, setChanges] = useState<CoachChange[]>([]);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const [m, c] = await Promise.all([coach.history(), coach.changes()]);
      setMessages(m);
      setChanges(c);
    } catch {
      setError("Couldn't load your chat. Check your connection and reload.");
    }
  }, []);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, reply, tool, changes]);

  async function send(answer?: string) {
    const text = (answer ?? draft).trim();
    if (!text || reply !== null) return;
    if (answer === undefined) setDraft("");
    setError(null);
    setReply("");
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", content: text, at: new Date().toISOString() }]);
    let failed = false;
    await coach.send(text, (e) => {
      if (e.type === "text") {
        setTool(null);
        setReply((r) => (r ?? "") + e.delta);
      } else if (e.type === "tool") setTool(e.name);
      else if (e.type === "error") {
        failed = true;
        setError(coachEventMessage(e));
      }
    });
    setReply(null);
    setTool(null);
    await load();
    if (failed && answer === undefined) setDraft(text);
  }

  async function clear() {
    try {
      await coach.clear();
      setMessages([]);
    } catch {
      setError("Couldn't clear the chat.");
    }
  }

  if (!signedIn) {
    return (
      <div className="empty">
        <p>Sign in with Google to talk to the coach.</p>
      </div>
    );
  }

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
          <button className="btn" onClick={() => void clear()} disabled={reply !== null}>
            Clear chat
          </button>
        )}
      </header>

      <div className="chat" aria-live="polite">
        {messages.length === 0 && reply === null && (
          <p className="muted chat-empty">
            Ask about your next session, a load for today, or how to move your bench. The coach reads your history, records and plan, and never changes a plan without your OK.
          </p>
        )}
        {messages.map((m, i) =>
          m.options && i === messages.length - 1 && reply === null ? (
            <div key={m.id} className="ask">
              <p className="ask-question">{m.content}</p>
              <div className="tiles">
                {m.options.map((o) => (
                  <button key={o} className="tile" onClick={() => void send(o)}>
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p key={m.id} className={`bubble ${m.role}`}>
              {m.content}
            </p>
          ),
        )}
        {reply !== null && (reply ? <p className="bubble assistant">{reply}</p> : <p className="bubble assistant working">{tool ? working(tool) : "Thinking"}…</p>)}
        {changes.map((c) => (
          <ChangeCard key={c.id} change={c} onDone={() => void load()} />
        ))}
        <div ref={end} />
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          value={draft}
          rows={2}
          maxLength={2000}
          placeholder="Message your coach"
          aria-label="Message your coach"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button className="btn primary" type="submit" disabled={!draft.trim() || reply !== null}>
          Send
        </button>
      </form>
    </div>
  );
}
