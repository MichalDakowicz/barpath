/** Messages to send with one tap: openers, a question's answers, suggested replies. */
export function ChatChips({ label, texts, strong, onPick }: { label: string; texts: readonly string[]; strong?: boolean; onPick: (text: string) => void }) {
  return (
    <div className={`chat-chips${strong ? " strong" : ""}`} role="group" aria-label={label}>
      {texts.map((t) => (
        <button key={t} type="button" className="chip" onClick={() => onPick(t)}>
          {t}
        </button>
      ))}
    </div>
  );
}
