import { enterPick, llmErrorMessage, llmTestMessage, modelListLine, modelNote, searchModels, typedModel, withCurrent, type LlmKeyInfo, type LlmModel } from "@barpath/core";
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
  const [cut, setCut] = useState(false);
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
      (r) => {
        if (!open) return;
        if (!r.ok) return setProblem(llmTestMessage(r, saved.provider));
        setModels(r.models);
        setCut(!!r.cut);
      },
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

  const all = models && withCurrent(models, saved.model);
  const hits = searchModels(all ?? [], query);
  const typed = typedModel(all ?? [], query);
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
      const id = enterPick(options, active, hits, query);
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
          {modelListLine(all, hits, cut)}
        </small>
      )}

      {options.length > 0 && (
        // A new search is a new list: kept, it would stay scrolled past the best hits.
        <ul key={query} className="lift-hits" id={listId} role="listbox" aria-label="Models">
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
