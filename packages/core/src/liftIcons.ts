// Pictograms for the lift picker on a 24×24 grid: the lifter from the side, facing right,
// with the bar seen end-on as a plate (a circle with the hole inside). Both apps draw this data.

export interface Circle {
  cx: number;
  cy: number;
  r: number;
}

export interface LiftIcon {
  /** Body and arms, stroked with round caps and joins. */
  d: string;
  head: Circle | null;
  /** Drawn filled, with the hole cut out (see PLATE_HOLE). */
  plate: Circle | null;
}

export const ICON_STROKE = 2.4;
/** Hole radius as a share of the plate's. */
export const PLATE_HOLE = 0.3;

const ICONS: Record<string, LiftIcon> = {
  // Bottom of a squat, bar on the upper back.
  squat: {
    d: "M11.5 8.5L6 14.5L13.5 15.5L12 21.5H15M11.5 9L14.5 11.5L12 8",
    head: { cx: 14.6, cy: 5.6, r: 2.2 },
    plate: { cx: 9.5, cy: 7.6, r: 3.9 },
  },
  // On the bench, bar locked out over the chest.
  bench: {
    d: "M2 17.5H19M4 17.5V21.5M17 17.5V21.5M6.5 15H13.5L17.5 11.5L20.5 21.5M7.5 15V7",
    head: { cx: 3.8, cy: 14.6, r: 2 },
    plate: { cx: 7.5, cy: 6.3, r: 4.6 },
  },
  // Set up over the bar, hips back, arms straight.
  deadlift: {
    d: "M5.5 11L13.5 8.5M5.5 11L11 14.5L10 21.5H12.5M13.5 8.5L15.5 17",
    head: { cx: 16.8, cy: 6.8, r: 2.2 },
    plate: { cx: 15.5, cy: 17.4, r: 4.1 },
  },
  // Standing, bar locked out overhead.
  ohp: {
    d: "M11 12.5V21.5H14M11 12.5L10 3.5",
    head: { cx: 13.4, cy: 9.2, r: 2.5 },
    plate: { cx: 10, cy: 3.5, r: 3.1 },
  },
  // Bent over, pulling the bar to the body.
  row: {
    d: "M5.5 11L14.5 9.5M5.5 11L8 16L6.8 21.5H9.8M14.5 9.5L13.5 16.5",
    head: { cx: 17.8, cy: 8, r: 2.1 },
    plate: { cx: 13.5, cy: 16.5, r: 4.2 },
  },
  // Hanging from the bar, knees bent.
  pullup: {
    d: "M3 2.5H21M7.5 2.5L9.5 11H14.5L16.5 2.5M12 11V16.5L9 18.5L10.5 21.5M12 16.5L15 18.5L13.5 21.5",
    head: { cx: 12, cy: 7.3, r: 2.5 },
    plate: null,
  },
};

/** A plate on its own, for lifts without their own pictogram. */
const FALLBACK: LiftIcon = { d: "", head: null, plate: { cx: 12, cy: 12, r: 10 } };

export const liftIcon = (exerciseId: string): LiftIcon => ICONS[exerciseId] ?? FALLBACK;
