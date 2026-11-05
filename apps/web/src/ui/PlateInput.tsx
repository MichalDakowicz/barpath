import { addPlate, kg, loadOf, type PlateStock } from "@barpath/core";
import { Barbell, perSideText } from "./Barbell";

/** Tap plates onto one side of the bar; the other side mirrors it. Tap a loaded plate to take it off. */
export function PlateInput({ perSide, stock, bar, onChange }: { perSide: number[]; stock: PlateStock[]; bar: number; onChange: (p: number[]) => void }) {
  return (
    <div className="plate-input">
      <span className="setting-label">Plates per side (optional) · {kg(bar)} kg bar</span>
      <div className="plate-add" role="group" aria-label="Add a plate">
        {stock.map((p) => (
          <button key={p.kg} type="button" className="chip" onClick={() => onChange(addPlate(perSide, p.kg))}>
            +{kg(p.kg)}
          </button>
        ))}
      </div>
      {perSide.length > 0 && (
        <>
          <Barbell perSide={perSide} label={`${perSideText(perSide)}, ${kg(loadOf(perSide, bar))} kg`} />
          <div className="plate-add" role="group" aria-label="Loaded plates">
            {perSide.map((p, i) => (
              <button key={i} type="button" className="chip loaded" aria-label={`Remove a ${kg(p)} kg plate`} onClick={() => onChange(perSide.filter((_, j) => j !== i))}>
                {kg(p)} ×
              </button>
            ))}
            <button type="button" className="chip" onClick={() => onChange([])}>
              Clear
            </button>
          </div>
        </>
      )}
    </div>
  );
}
