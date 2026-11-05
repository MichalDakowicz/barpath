import type { Point } from "@barpath/core";
import Svg, { Polyline } from "react-native-svg";

/** Tiny e1RM line for a lift tile. Nothing until there are two days to connect. */
export function Spark({ points, color }: { points: Point[]; color: string }) {
  if (points.length < 2) return null;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const span = Math.max(...vals) - min || 1;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 196 + 2},${44 - ((p.value - min) / span) * 40}`).join(" ");
  return (
    <Svg width="100%" height={36} viewBox="0 0 200 46" preserveAspectRatio="none">
      <Polyline points={d} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </Svg>
  );
}
