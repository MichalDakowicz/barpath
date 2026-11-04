import { e1rm, type LoggedSet } from "@barpath/core";

export interface Point {
  day: string;
  value: number;
}

/** Best e1RM per calendar day, oldest first. */
export function e1rmSeries(sets: LoggedSet[]): Point[] {
  const byDay = new Map<string, number>();
  for (const s of sets) {
    if (s.reps > 10) continue;
    const day = s.at.slice(0, 10);
    const v = e1rm(s.weight, s.reps, s.rpe);
    if (v > (byDay.get(day) ?? 0)) byDay.set(day, v);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, value]) => ({ day, value }));
}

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

export function E1rmChart({ points, prDays }: { points: Point[]; prDays: Set<string> }) {
  if (points.length < 2) return <p className="muted">Not enough data for a chart yet. One more session.</p>;
  const W = 720;
  const H = 260;
  const pad = { l: 44, r: 16, t: 16, b: 30 };
  const vals = points.map((p) => p.value);
  const lo = Math.floor((Math.min(...vals) - 2.5) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 2.5) / 5) * 5;
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const ticks = [lo, (lo + hi) / 2, hi];
  const last = points[points.length - 1]!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`e1RM trend, latest ${last.value.toFixed(1)} kg`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1.5" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end">
            {Math.round(t)}
          </text>
        </g>
      ))}
      <polyline
        points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
        fill="none"
        stroke="var(--fg)"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {points.map((p, i) =>
        prDays.has(p.day) ? (
          <circle key={p.day} cx={x(i)} cy={y(p.value)} r="8" fill="var(--orange)" stroke="var(--edge)" strokeWidth="2.5" />
        ) : (
          <circle key={p.day} cx={x(i)} cy={y(p.value)} r="4" fill="var(--fg)" />
        ),
      )}
      <text x={pad.l} y={H - 8}>
        {points[0]!.day.slice(5)}
      </text>
      <text x={W - pad.r} y={H - 8} textAnchor="end">
        {last.day.slice(5)}
      </text>
    </svg>
  );
}
