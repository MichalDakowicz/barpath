import { BAR_WEIGHTS, EQUIPMENT, EQUIPMENT_LABEL, kg, PLATE_SIZES, PLENTY, setPlateCount, type Gym } from "@barpath/core";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

/** Everything about one gym: bars, plate counts, dumbbells, machine stacks, equipment. */
export function GymEditor({ gym, onChange }: { gym: Gym; onChange: (g: Gym) => void }) {
  const set = (p: Partial<Gym>) => onChange({ ...gym, ...p });
  const count = (size: number) => gym.plates.find((p) => p.kg === size)?.count ?? 0;
  const db = gym.dumbbells;

  return (
    <div className="gym-editor">
      <label className="gym-field">
        <span className="setting-label">Name</span>
        <input className="text-input" value={gym.name} maxLength={60} onChange={(e) => set({ name: e.target.value || gym.name })} />
      </label>

      <div className="gym-field">
        <span className="setting-label">Bars here (first is the usual one)</span>
        <div className="chips" role="group" aria-label="Bars">
          {BAR_WEIGHTS.map((w) => (
            <button
              key={w}
              type="button"
              className="chip"
              aria-pressed={gym.bars.includes(w)}
              onClick={() => set({ bars: gym.bars.includes(w) ? gym.bars.filter((b) => b !== w) : [...gym.bars, w] })}
            >
              {w} kg{gym.bars[0] === w ? " · usual" : ""}
            </button>
          ))}
        </div>
      </div>

      {gym.bars.length > 0 && (
        <div className="gym-field">
          <span className="setting-label">Plates, both sides together ({PLENTY} = plenty)</span>
          <div className="plate-counts">
            {PLATE_SIZES.map((size) => (
              <div key={size} className={count(size) ? "plate-count on" : "plate-count"}>
                <span>{kg(size)} kg</span>
                <button type="button" aria-label={`Fewer ${kg(size)} kg plates`} onClick={() => set({ plates: setPlateCount(gym.plates, size, count(size) - 2) })}>
                  −
                </button>
                <strong>{count(size) >= PLENTY ? "lots" : count(size)}</strong>
                <button type="button" aria-label={`More ${kg(size)} kg plates`} onClick={() => set({ plates: setPlateCount(gym.plates, size, count(size) + 2) })}>
                  +
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="gym-field">
        <span className="setting-label">Dumbbells</span>
        <div className="row">
          <label className="chip-toggle">
            <input type="checkbox" checked={db !== null} onChange={(e) => set({ dumbbells: e.target.checked ? { min: 2, max: 30, step: 2 } : null })} /> Has dumbbells
          </label>
          {db && (
            <>
              {(["min", "max", "step"] as const).map((k) => (
                <label key={k} className="mini-field">
                  <span className="setting-label">{k}, kg</span>
                  <input
                    className="text-input"
                    inputMode="decimal"
                    defaultValue={db[k]}
                    onBlur={(e) => {
                      const v = num(e.target.value);
                      if (v !== undefined && v > 0 && v <= 200) set({ dumbbells: { ...db, [k]: v } });
                    }}
                  />
                </label>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="gym-field">
        <span className="setting-label">Machine stacks</span>
        <div className="row">
          <label className="chip-toggle">
            <input type="checkbox" checked={gym.stackStep !== null} onChange={(e) => set({ stackStep: e.target.checked ? 5 : null })} /> Has machines
          </label>
          {gym.stackStep !== null && (
            <label className="mini-field">
              <span className="setting-label">step, kg</span>
              <input
                className="text-input"
                inputMode="decimal"
                defaultValue={gym.stackStep}
                onBlur={(e) => {
                  const v = num(e.target.value);
                  if (v !== undefined && v > 0 && v <= 25) set({ stackStep: v });
                }}
              />
            </label>
          )}
        </div>
      </div>

      <div className="gym-field">
        <span className="setting-label">Equipment</span>
        <div className="chips" role="group" aria-label="Equipment">
          {EQUIPMENT.map((e) => (
            <button
              key={e}
              type="button"
              className="chip"
              aria-pressed={gym.equipment.includes(e)}
              onClick={() => set({ equipment: gym.equipment.includes(e) ? gym.equipment.filter((x) => x !== e) : [...gym.equipment, e] })}
            >
              {EQUIPMENT_LABEL[e]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
