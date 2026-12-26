import { COACH_NOTES_COPY as COPY, coachNoteViews, createCoachNotes, type CoachNote } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const api = createCoachNotes(supabase!);

/** What the coach remembers about the lifter: every note, newest first, each with Delete. Signed in only. */
export function CoachNotes() {
  const [notes, setNotes] = useState<CoachNote[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  // Only the newest load counts: a slow one must not bring back a deleted note.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoadError(false);
    try {
      const list = await api.list();
      if (mine === latest.current) setNotes(list);
    } catch {
      if (mine === latest.current) setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A failed load is tried again when the connection comes back.
  useEffect(() => {
    if (!loadError) return;
    const again = () => void load();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [loadError, load]);

  function ask(id: string | null) {
    setDeleteError(false);
    setConfirming(id);
  }

  async function remove(id: string) {
    setBusy(true);
    setDeleteError(false);
    try {
      await api.remove(id);
      // Gone at once, so a failed reload cannot leave it, or a stop sign it cleared, shown wrongly.
      setNotes((prev) => prev && prev.filter((n) => n.id !== id));
      setConfirming(null);
      title.current?.focus();
      void load();
    } catch {
      setDeleteError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="llm-form" aria-labelledby="coach-notes">
      <h3 className="setting-label coach-notes-title" id="coach-notes" ref={title} tabIndex={-1}>
        {COPY.title}
      </h3>
      <p className="llm-intro">{COPY.intro}</p>

      {loadError && (
        <div className="row">
          <span className="log-pr-error" role="alert">
            {COPY.loadFailed}
          </span>
          <button className="btn" type="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {!notes && !loadError && <p className="llm-intro llm-note">{COPY.loading}</p>}
      {notes?.length === 0 && <p className="llm-intro llm-note">{COPY.empty}</p>}

      {!!notes?.length && (
        <ul className="coach-notes">
          {coachNoteViews(notes).map((n) => (
            <li className="llm-key" key={n.id}>
              <div className="coach-note-head">
                <span>
                  <span className="llm-note">{n.day}</span>
                  {n.open && <span className="badge">{COPY.open}</span>}
                </span>
                <button className="btn" type="button" disabled={busy} aria-expanded={confirming === n.id} aria-label={`Delete note: ${n.note}`} onClick={() => ask(n.id)}>
                  Delete
                </button>
              </div>
              <p className="coach-note-text">{n.note}</p>
              {n.open && <strong>{COPY.openText}</strong>}
              {confirming === n.id && (
                <div className="danger-box" role="group" aria-label={COPY.deleteTitle}>
                  <p className="coach-note-text" role="status">
                    <strong>{COPY.deleteTitle}</strong> {n.deleteText}
                  </p>
                  {deleteError && (
                    <p className="log-pr-error" role="alert">
                      {COPY.deleteFailed}
                    </p>
                  )}
                  <div className="row">
                    <button className="btn danger" type="button" disabled={busy} onClick={() => void remove(n.id)}>
                      {busy ? "Deleting…" : "Delete note"}
                    </button>
                    <button className="btn" type="button" disabled={busy} onClick={() => ask(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
