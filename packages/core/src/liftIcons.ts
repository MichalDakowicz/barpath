// Pictograms for the lift picker, drawn on a 24×24 grid. Both apps render the same data:
// a stroked path for the body and bar, a head, and filled plates.

export interface LiftIcon {
  /** Stroked with round caps and joins. */
  d: string;
  head: { cx: number; cy: number; r: number };
  /** Filled rectangles: x, y, width, height. */
  plates: [number, number, number, number][];
}

/** A bar from x1 to x2 at height y, with a plate at each end. */
function bar(x1: number, x2: number, y: number, h = 5.5): Pick<LiftIcon, "plates"> & { d: string } {
  return {
    d: `M${x1} ${y}H${x2}`,
    plates: [
      [x1 + 0.6, y - h / 2, 1.8, h],
      [x2 - 2.4, y - h / 2, 1.8, h],
    ],
  };
}

function icon(body: string, head: [number, number], b: ReturnType<typeof bar> | null): LiftIcon {
  return { d: `${body}${b ? b.d : ""}`, head: { cx: head[0], cy: head[1], r: 2 }, plates: b ? b.plates : [] };
}

const ICONS: Record<string, LiftIcon> = {
  // Bottom of a squat, bar across the upper back.
  squat: icon("M10.5 7.5L8.5 13.5L14 14L13 20.5H15.5", [11, 4.5], bar(2.5, 19.5, 8.5)),
  // Lying on a bench, arms locked out.
  bench: icon("M2.5 16.5H17M5 16.5V20.5M15 16.5V20.5M7.5 14.5H13L16.5 12L18.5 20M9 14.5V7", [5, 14], bar(3, 15, 6.5, 5)),
  // Hinged over the bar at the shins.
  deadlift: icon("M13.5 8.5L8 12.5L11 16L10.5 21M13 9V17.5", [15.5, 6], bar(5.5, 21.5, 18.5)),
  // Bar pressed overhead.
  ohp: icon("M12 10.5V16M12 16L10 21M12 16L14 21M7.5 4L12 11L16.5 4", [12, 8], bar(2.5, 21.5, 4, 4.5)),
  // Bent over, pulling the bar to the body.
  row: icon("M15.5 8.5L7 10.5L8.5 15.5L7.5 21M14 9V13.5", [17.5, 7], bar(9.5, 22, 14)),
  // Hanging from a pull-up bar.
  pullup: icon("M3 3H21M7 3L12 11L17 3M12 11V16.5M12 16.5L10.5 21.5M12 16.5L13.5 21.5", [12, 8.5], null),
};

/** A loaded bar, for lifts without their own pictogram. */
const FALLBACK: LiftIcon = { d: "M2 12H22", head: { cx: 0, cy: 0, r: 0 }, plates: [[4, 6, 2.5, 12], [7, 8, 2, 8], [17.5, 6, 2.5, 12], [15, 8, 2, 8]] };

export const liftIcon = (exerciseId: string): LiftIcon => ICONS[exerciseId] ?? FALLBACK;
