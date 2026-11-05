import { brights, ink, kg, PLATE_ACCENT, plateShape } from "@barpath/core";
import Svg, { Rect } from "react-native-svg";
import { useBlackPlates } from "../lib/plateStyle";
import { useTheme } from "../theme/useTheme";

const W = 660;
const H = 190;
const MID = H / 2;
const COLLAR_L = 214;
const COLLAR_R = W - COLLAR_L;
const SLEEVE = 190;
const PLATE_W = 32;
const PLATE_H = 176;

/** A loaded barbell seen from the front: the same plates on each side, heaviest inside. */
export function Barbell({ perSide, label }: { perSide: number[]; label: string }) {
  const { colors } = useTheme();
  const black = useBlackPlates();
  const widths = perSide.map((p) => plateShape(p).width * PLATE_W);
  const total = widths.reduce((t, w) => t + w + 2, 0);
  const fit = Math.min(1, (SLEEVE - 8) / (total || 1));

  const side = (dir: 1 | -1) => {
    let x = dir === 1 ? COLLAR_R + 12 : COLLAR_L - 12;
    return perSide.map((p, i) => {
      const w = widths[i]! * fit;
      const h = plateShape(p).height * PLATE_H;
      const left = dir === 1 ? x : x - w;
      x += dir * (w + 2 * fit);
      const accent = PLATE_ACCENT[p];
      const fill = black ? "#161616" : accent ? brights[accent] : colors.surface;
      const stroke = black ? "#5a5650" : accent ? ink.outline : colors.muted;
      return <Rect key={`${dir}-${i}`} x={left} y={MID - h / 2} width={w} height={h} rx={Math.min(5, w / 3)} fill={fill} stroke={stroke} strokeWidth={2} />;
    });
  };

  return (
    <Svg width="100%" height={undefined} style={{ aspectRatio: W / H }} viewBox={`0 0 ${W} ${H}`} accessibilityLabel={label} accessibilityRole="image">
      <Rect x={COLLAR_L} y={MID - 5} width={COLLAR_R - COLLAR_L} height={10} rx={5} fill={colors.muted} />
      <Rect x={COLLAR_L - SLEEVE - 12} y={MID - 9} width={SLEEVE + 12} height={18} rx={5} fill={colors.muted} />
      <Rect x={COLLAR_R} y={MID - 9} width={SLEEVE + 12} height={18} rx={5} fill={colors.muted} />
      <Rect x={COLLAR_L - 12} y={MID - 22} width={12} height={44} rx={3} fill={colors.fg} />
      <Rect x={COLLAR_R} y={MID - 22} width={12} height={44} rx={3} fill={colors.fg} />
      {side(-1)}
      {side(1)}
    </Svg>
  );
}

export const perSideText = (perSide: number[]) => (perSide.length ? `${perSide.map(kg).join(" + ")} per side` : "Empty bar");
