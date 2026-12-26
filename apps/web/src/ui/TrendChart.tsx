import { useLayoutEffect, useRef, useState } from "react";
import { kgHalf, type Point } from "@barpath/core";

const PAD = { l: 44, r: 16, t: 16, b: 30 };
const DAY = 864e5;
const TIP_W = 168;
const tickFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const tipFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const time = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** e1RM over real time (gaps between sessions show as gaps); PR days get a big orange dot. */
export function TrendChart({ points, prDays }: { points: Point[]; prDays: Set<string> }) {
  const [box, width] = useWidth();
  return (
    <div ref={box}>
      {points.length < 2 ? (
        <p className="muted">Not enough sessions in this period for a chart.</p>
      ) : (
        // Drawn at the real width so labels stay the same size on a phone and a monitor.
        <Plot points={points} prDays={prDays} W={Math.max(width, 280)} />
      )}
    </div>
  );
}

function Plot({ points, prDays, W }: { points: Point[]; prDays: Set<string>; W: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const narrow = W < 500;
  const H = narrow ? 220 : 260;
  const ticks = narrow ? [0, 0.5, 1] : [0, 1 / 3, 2 / 3, 1];
  const t0 = time(points[0]!.day);
  const t1 = Math.max(time(points[points.length - 1]!.day), t0 + DAY);
  const vals = points.map((p) => p.value);
  const lo = Math.floor((Math.min(...vals) - 2.5) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 2.5) / 5) * 5;
  const x = (day: string) => PAD.l + ((time(day) - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const last = points[points.length - 1]!;
  const on = hover === null ? null : points[hover];

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.day) - px) < Math.abs(x(points[best]!.day) - px)) best = i;
    });
    setHover(best);
  }

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`e1RM trend, latest ${kgHalf(last.value)} kg`}
      onPointerMove={pick}
      onPointerLeave={() => setHover(null)}
    >
      {[lo, (lo + hi) / 2, hi].map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1.5" />
          <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end">
            {Math.round(t)}
          </text>
        </g>
      ))}
      {ticks.map((f, i) => (
        <text key={f} x={PAD.l + f * (W - PAD.l - PAD.r)} y={H - 8} textAnchor={i === 0 ? "start" : f === 1 ? "end" : "middle"}>
          {tickFmt.format(t0 + f * (t1 - t0))}
        </text>
      ))}
      <polyline
        points={points.map((p) => `${x(p.day)},${y(p.value)}`).join(" ")}
        fill="none"
        stroke="var(--fg)"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {on && <line x1={x(on.day)} x2={x(on.day)} y1={PAD.t} y2={H - PAD.b} stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 4" />}
      {points.map((p) =>
        prDays.has(p.day) ? (
          <circle key={p.day} cx={x(p.day)} cy={y(p.value)} r="8" fill="var(--orange)" stroke="var(--edge)" strokeWidth="2.5" />
        ) : (
          <circle key={p.day} cx={x(p.day)} cy={y(p.value)} r="4" fill="var(--fg)" />
        ),
      )}
      {on && (
        <Readout
          left={Math.min(Math.max(x(on.day) - TIP_W / 2, PAD.l), W - PAD.r - TIP_W)}
          top={y(on.value) - 62 < PAD.t ? y(on.value) + 14 : y(on.value) - 62}
          point={on}
          pr={prDays.has(on.day)}
        />
      )}
    </svg>
  );
}

function Readout({ left, top, point, pr }: { left: number; top: number; point: Point; pr: boolean }) {
  return (
    <g className="readout" pointerEvents="none">
      <rect x={left} y={top} width={TIP_W} height={48} rx="10" />
      <text x={left + 12} y={top + 20} className="readout-val">
        {kgHalf(point.value)} kg{pr ? " · PR" : ""}
      </text>
      <text x={left + 12} y={top + 38}>
        {tipFmt.format(time(point.day))}
      </text>
    </g>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Before the first paint, or the chart comes in small and grows.
    setWidth(Math.round(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
