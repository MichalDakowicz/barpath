import { kg, PLATE_SIZES, togglePlate, type PlateStock } from "@barpath/core";

/** The plate sizes at your gym: plate math and warm-ups on the phone use these. */
export function PlateEditor({ plates, onChange }: { plates: PlateStock[]; onChange: (plates: PlateStock[]) => void }) {
  return (
    <div className="chips" role="group" aria-label="Plate sizes">
      {PLATE_SIZES.map((size) => (
        <button key={size} type="button" className="chip" aria-pressed={plates.some((p) => p.kg === size)} onClick={() => onChange(togglePlate(plates, size))}>
          {kg(size)} kg
        </button>
      ))}
    </div>
  );
}
