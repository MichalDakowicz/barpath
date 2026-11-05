import { brights, kgHalf, type Point } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

const H = 200;
/** Chart plus its readout line, so a placeholder can hold the same space. */
export const TREND_BOX = H + 6 + 15;
// Right and top padding leave room for a PR dot (r 7 + stroke) at the edge.
const PAD = { l: 34, r: 12, t: 12, b: 24 };
const DAY = 864e5;
const tickFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const tipFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** e1RM over real time (gaps between sessions show as gaps); PR days get a big orange dot. Tap to read a point. */
export function TrendChart({ points, prDays }: { points: Point[]; prDays: Set<string> }) {
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const vals = points.map((p) => p.value);
  const lo = Math.floor((Math.min(...vals) - 2.5) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 2.5) / 5) * 5;
  const t0 = time(points[0]!.day);
  const t1 = Math.max(time(points[points.length - 1]!.day), t0 + DAY);
  const x = (day: string) => PAD.l + ((time(day) - t0) / (t1 - t0)) * (w - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const label = { fontFamily: fonts.mono, fontSize: 11, fill: colors.muted };
  const last = points[points.length - 1]!;
  const on = picked === null ? null : points[picked];

  function pick(px: number) {
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.day) - px) < Math.abs(x(points[best]!.day) - px)) best = i;
    });
    setPicked(best === picked ? null : best);
  }

  return (
    <View>
      <Pressable
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onPress={(e) => pick(e.nativeEvent.locationX)}
        accessibilityRole="image"
        accessibilityLabel={`e1RM trend, latest ${kgHalf(last.value)} kg`}
        accessibilityHint="Tap a point to read it"
      >
        {w > 0 && (
          <Svg width={w} height={H}>
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <Line key={t} x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke={colors.line} strokeWidth={1.5} />
            ))}
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <SvgText key={`t${t}`} x={PAD.l - 6} y={y(t) + 4} textAnchor="end" {...label}>
                {Math.round(t)}
              </SvgText>
            ))}
            {[0, 0.5, 1].map((f, i) => (
              <SvgText key={f} x={PAD.l + f * (w - PAD.l - PAD.r)} y={H - 6} textAnchor={i === 0 ? "start" : f === 1 ? "end" : "middle"} {...label}>
                {tickFmt.format(t0 + f * (t1 - t0))}
              </SvgText>
            ))}
            <Polyline points={points.map((p) => `${x(p.day)},${y(p.value)}`).join(" ")} fill="none" stroke={colors.fg} strokeWidth={3} strokeLinejoin="round" />
            {on && <Line x1={x(on.day)} x2={x(on.day)} y1={PAD.t} y2={H - PAD.b} stroke={colors.muted} strokeWidth={1.5} strokeDasharray="4 4" />}
            {points.map((p) =>
              prDays.has(p.day) ? (
                <Circle key={p.day} cx={x(p.day)} cy={y(p.value)} r={7} fill={brights.orange} stroke={colors.edge} strokeWidth={2.5} />
              ) : (
                <Circle key={p.day} cx={x(p.day)} cy={y(p.value)} r={3.5} fill={colors.fg} />
              ),
            )}
          </Svg>
        )}
      </Pressable>
      <Text style={[s.readout, { color: on ? colors.fg : colors.muted }]}>
        {on ? `${kgHalf(on.value)} kg${prDays.has(on.day) ? " · PR" : ""} · ${tipFmt.format(time(on.day))}` : "Tap the chart to read a point"}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  readout: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.5, textTransform: "uppercase", paddingTop: 6 },
});
