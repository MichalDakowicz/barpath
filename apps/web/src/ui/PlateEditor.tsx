import { kg, PLATE_SIZES, setPlateCount, type PlateStock } from "@barpath/core";

/** How many of each plate there are, in pairs: plate math and warm-ups on the phone use these. */
export function PlateEditor({ plates, onChange }: { plates: PlateStock[]; onChange: (plates: PlateStock[]) => void }) {
  return (
    <ul className="plates" aria-label="Plates">
      {PLATE_SIZES.map((size) => {
        const count = plates.find((p) => p.kg === size)?.count ?? 0;
        return (
          <li key={size} className={count ? "plate" : "plate none"}>
            <strong>{kg(size)}</strong>
            <button type="button" className="icon-btn" aria-label={`Remove a pair of ${kg(size)} kg plates`} disabled={!count} onClick={() => onChange(setPlateCount(plates, size, count - 2))}>
              −
            </button>
            <span aria-label={`${count} plates of ${kg(size)} kg`}>×{count}</span>
            <button type="button" className="icon-btn" aria-label={`Add a pair of ${kg(size)} kg plates`} disabled={count >= 40} onClick={() => onChange(setPlateCount(plates, size, count + 2))}>
              +
            </button>
          </li>
        );
      })}
    </ul>
  );
}
