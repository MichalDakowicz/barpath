import { llmErrorMessage, llmTestMessage, modelNote, searchModels, typedModel, type LlmKeyInfo, type LlmModel } from "@barpath/core";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { LlmCallError, llmModels } from "../lib/llm";

interface LlmModelPickerProps {
  saved: LlmKeyInfo;
  busy: boolean;
  onPick: (model: string) => void;
  onClose: () => void;
}

/** The provider's current models, searchable; what is typed can also be used as it is. */
export function LlmModelPicker({ saved, busy, onPick, onClose }: LlmModelPickerProps) {
  const [models, setModels] = useState<LlmModel[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    let open = true;
    setProblem(null);
    llmModels(saved.provider).then(
      (r) => open && (r.ok ? setModels(r.models) : setProblem(llmTestMessage(r))),
      (e) => open && setProblem(llmErrorMessage(e instanceof LlmCallError ? e.code : undefined)),
    );
    return () => void (open = false);
  }, [saved.provider, tries]);

  // Keyboard users land in the search and go back to the button they came from.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => opener?.focus();
  }, []);

  const hits = searchModels(models ?? [], query, saved.model);
  const typed = typedModel(models ?? [], query);
  const options = [...hits.map((m) => m.id), ...(typed ? [typed] : [])];
  const optionId = (i: number) => `${listId}-${i}`;

  function move(to: number) {
    setActive(to);
    document.getElementById(optionId(to))?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown" && options.length) move(Math.min(active + 1, options.length - 1));
    else if (e.key === "ArrowUp" && options.length) move(Math.max(active - 1, 0));
    else if (e.key === "Enter") {
      // Without a marked row, Enter only takes what cannot be meant otherwise.
      const id = options[active] ?? options.find((o) => o === query.trim() && (o !== typed || !hits.length));
      if (id && !busy) onPick(id);
    } else return;
    e.preventDefault();
  }

  const option = (id: string, i: number) => ({
    id: optionId(i),
    role: "option",
    "aria-selected": id === saved.model,
    "aria-disabled": busy,
    className: i === active ? "on" : undefined,
    // The search keeps the focus, so the arrow keys go on working.
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: () => !busy && onPick(id),
  });

  return (
    <div className="llm-picker">
      <input
        ref={input}
        className="text-input"
        type="search"
        role="combobox"
        aria-label="Search models or type a model id"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && active < options.length ? optionId(active) : undefined}
        placeholder="Search, or type a model id"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />

      {problem ? (
        <div className="row">
          <span className="log-pr-error" role="alert">
            Couldn't load the models. {problem}
          </span>
          <button className="btn" type="button" onClick={() => setTries((n) => n + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <small className="llm-note" role="status">
          {!models ? "Loading models…" : !models.length ? "The provider lists no models. Type a model id." : !hits.length ? "No match." : `${hits.length} ${hits.length === 1 ? "model" : "models"}`}
        </small>
      )}

      {options.length > 0 && (
        <ul className="lift-hits" id={listId} role="listbox" aria-label="Models">
          {hits.map((m, i) => (
            <li key={m.id} {...option(m.id, i)}>
              <strong>{m.id}</strong>
              {m.id === saved.model && <span className="llm-current">In use</span>}
              {modelNote(m) && <small>{modelNote(m)}</small>}
            </li>
          ))}
          {typed && (
            <li {...option(typed, hits.length)}>
              <strong>Use “{typed}”</strong>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
