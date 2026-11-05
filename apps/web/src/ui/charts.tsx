import type { Point } from "@barpath/core";

export function Spark({ points }: { points: Point[] }) {
  if (points.length < 2) return null;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const span = Math.max(...vals) - min || 1;
  const d = points
    .map((p, i) => `${(i / (points.length - 1)) * 196 + 2},${44 - ((p.value - min) / span) * 40}`)
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
