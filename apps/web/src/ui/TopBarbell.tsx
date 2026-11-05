import { dayLabel, kg, topBarbell, type LoggedSet, type Profile } from "@barpath/core";
import { setBlackPlates, useBlackPlates } from "../lib/plateStyle";
import { Barbell, perSideText } from "./Barbell";

/** The lift's heaviest set, loaded on a bar with the plates entered for it (or worked out). */
export function TopBarbell({ sets, profile }: { sets: LoggedSet[]; profile: Profile }) {
  const black = useBlackPlates();
  const view = topBarbell(sets, profile.bar_kg, profile.plates);
  if (!view) return null;
  const { set, perSide, exact } = view;
  const plates = `${exact ? "" : "≈ "}${perSideText(perSide)}`;
  return (
    <section className="top-bar" aria-labelledby="top-bar">
      <Barbell perSide={perSide} label={`${kg(set.weight)} kg: ${plates}`} />
      <p className="top-bar-cap">
        <span className="h2" id="top-bar">
          {kg(set.weight)} kg × {set.reps}
        </span>
        <span>
          Heaviest · {dayLabel(set.at.slice(0, 10))} · {plates}
          {!exact && " (closest your plates make)"}
        </span>
      </p>
      <button type="button" className="chip plate-toggle" aria-pressed={black} onClick={() => setBlackPlates(!black)}>
        Black plates
      </button>
    </section>
  );
}
