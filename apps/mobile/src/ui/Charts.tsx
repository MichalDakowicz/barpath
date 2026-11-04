import { brights, type Point } from "@barpath/core";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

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

const H = 200;
// Right and top padding leave room for a PR dot (r 7 + stroke) at the edge.
const PAD = { l: 34, r: 12, t: 12, b: 24 };

/** e1RM trend drawn at the measured width; PR days get a big orange dot. */
export function TrendChart({ points, prDays }: { points: Point[]; prDays: Set<string> }) {
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const vals = points.map((p) => p.value);
  const lo = Math.floor((Math.min(...vals) - 2.5) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 2.5) / 5) * 5;
  const x = (i: number) => PAD.l + (i / Math.max(1, points.length - 1)) * (w - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const label = { fontFamily: fonts.mono, fontSize: 11, fill: colors.muted };
  const last = points[points.length - 1];

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityLabel={`e1RM trend, latest ${last?.value.toFixed(1)} kg`}>
      {w > 0 && last && (
        <Svg width={w} height={H}>
          {[lo, (lo + hi) / 2, hi].map((t) => (
            <Line key={t} x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke={colors.line} strokeWidth={1.5} />
          ))}
          {[lo, (lo + hi) / 2, hi].map((t) => (
            <SvgText key={`t${t}`} x={PAD.l - 6} y={y(t) + 4} textAnchor="end" {...label}>
              {Math.round(t)}
            </SvgText>
          ))}
          <Polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke={colors.fg} strokeWidth={3} strokeLinejoin="round" />
          {points.map((p, i) =>
            prDays.has(p.day) ? (
              <Circle key={p.day} cx={x(i)} cy={y(p.value)} r={7} fill={brights.orange} stroke={colors.edge} strokeWidth={2.5} />
            ) : (
              <Circle key={p.day} cx={x(i)} cy={y(p.value)} r={3.5} fill={colors.fg} />
            ),
          )}
          <SvgText x={PAD.l} y={H - 6} {...label}>
            {points[0]!.day.slice(5)}
          </SvgText>
          <SvgText x={w - PAD.r} y={H - 6} textAnchor="end" {...label}>
            {last.day.slice(5)}
          </SvgText>
        </Svg>
      )}
    </View>
  );
}
