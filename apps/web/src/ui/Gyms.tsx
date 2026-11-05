import { useState } from "react";
import { GYM_TEMPLATES, newGym, type GymTemplate } from "@barpath/core";
import { deleteGym, saveGym, setActiveGym, useGyms, useGymsError } from "../lib/gyms";
import { GymEditor } from "./GymEditor";

/** Profile section: your gyms, which one you're at, and what each one has. */
export function Gyms() {
  const gyms = useGyms();
  const error = useGymsError();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  function add(template: GymTemplate) {
    const g = { ...newGym(template, crypto.randomUUID(), new Date().toISOString()), active: gyms.length === 0 };
    saveGym(g);
    setOpen(g.id);
    setAdding(false);
  }

  function remove(id: string, name: string) {
    if (window.confirm(`Delete ${name}? Your logged sets stay.`)) void deleteGym(id);
  }

  return (
    <section className="section" aria-labelledby="gyms">
      <div className="section-head">
        <h2 className="h2" id="gyms">
          Gyms
        </h2>
        <span>plate math uses the one you're at</span>
      </div>
      {error && <p className="log-pr-error">{error}</p>}
      <ul className="gym-list">
        {gyms.map((g) => (
          <li key={g.id} className="panel">
            <div className="gym-head">
              <label className="gym-pick">
                <input type="radio" name="active-gym" checked={g.active} onChange={() => setActiveGym(g.id)} />
                <strong>{g.name}</strong>
                {g.active && <span className="badge">Here now</span>}
              </label>
              <span className="row" style={{ gap: 12 }}>
                <button type="button" className="link-btn" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                  {open === g.id ? "Done" : "Edit"}
                </button>
                <button type="button" className="link-btn" onClick={() => remove(g.id, g.name)}>
                  Delete
                </button>
              </span>
            </div>
            {open === g.id && <GymEditor gym={g} onChange={saveGym} />}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="segmented" role="group" aria-label="Start from">
          {GYM_TEMPLATES.map((t) => (
            <button key={t.id} type="button" onClick={() => add(t.id)}>
              {t.label}
              <small>{t.hint}</small>
            </button>
          ))}
        </div>
      ) : (
        <div>
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            Add a gym
          </button>
        </div>
      )}
    </section>
  );
}
