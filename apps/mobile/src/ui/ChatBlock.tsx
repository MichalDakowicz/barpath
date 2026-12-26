import { brights, drawnBlock, kg, kgHalf, radius, trendWords, volumeRows, volumeTitle, type ChatBlock as Block, type DrawnBlock, type LiftTrendBlock, type SessionBlock, type VolumeBlock } from "@barpath/core";
import { memo, useMemo, type ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Barbell, perSideText } from "./Barbell";
import { SessionLines } from "./SessionLines";
import { Sticker } from "./Sticker";
import { TextButton } from "./TextButton";
import { TREND_BOX, TrendChart } from "./TrendChart";
import { Body } from "./Type";

export interface ChatBlockProps {
  block: Block;
  onLift: (id: string) => void;
  /** `week` of the cycle, from 0. */
  onSession: (planId: string, sessionId: string, week?: number) => void;
}

/** A picture the coach put under its answer, drawn from the numbers saved with it. */
export const ChatBlock = memo(function ChatBlock({ block, onLift, onSession }: ChatBlockProps) {
  const { colors } = useTheme();
  const drawn = drawnBlock(block);
  if (!drawn) return <Body style={[s.text, { backgroundColor: colors.tint }]}>{block.text}</Body>;
  return (
    <View style={[s.card, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      {drawn.component === "session" ? (
        <Session block={drawn} onSession={onSession} />
      ) : (
        <View accessible accessibilityRole="image" accessibilityLabel={drawn.text}>
          <View importantForAccessibility="no-hide-descendants">
            <Picture block={drawn} />
          </View>
        </View>
      )}
      {drawn.component === "lift_trend" && (
        <View style={s.link}>
          <TextButton label="Open in Records" onPress={() => onLift(drawn.exerciseId)} />
        </View>
      )}
    </View>
  );
});

function Picture({ block }: { block: Exclude<DrawnBlock, SessionBlock> }) {
  switch (block.component) {
    case "lift_trend":
      return <Trend block={block} />;
    case "bar_load":
      return (
        <>
          <Barbell perSide={block.perSide} label={block.text} />
          <Name>{block.name}</Name>
          <Big value={kg(block.weight)}>
            <Body style={s.bold}>
              {block.sets !== null && `${block.sets} × `}
              {block.reps}
              {block.sets === null && (block.reps === 1 ? " rep" : " reps")}
            </Body>
          </Big>
          <Kind>
            {!block.exact && "≈ "}
            {perSideText(block.perSide)}
            {!block.exact && " (closest your plates make)"}
          </Kind>
        </>
      );
    case "volume":
      return <Volume block={block} />;
  }
}

function Trend({ block }: { block: LiftTrendBlock }) {
  const prs = useMemo(() => new Set(block.prDays), [block]);
  const words = trendWords(block);
  return (
    <>
      <Kind>{words.label}</Kind>
      <Name>{block.name}</Name>
      <Big value={kgHalf(block.now)}>
        {words.gain && <Sticker style={s.gain}>{words.gain}</Sticker>}
        {words.change && <Body style={s.bold}>{words.change}</Body>}
      </Big>
      <View style={s.chart}>
        <TrendChart points={block.points} prDays={prs} />
      </View>
      {prs.size > 0 && <Kind>orange = new PR</Kind>}
    </>
  );
}

const STATE_COLOR = { under: brights.yellow, in: brights.green, over: brights.red };

function Volume({ block }: { block: VolumeBlock }) {
  const { colors } = useTheme();
  const large = useWindowDimensions().fontScale > 1.4;
  return (
    <>
      <Name>{volumeTitle(block)}</Name>
      <View style={s.rows}>
        {volumeRows(block).map((m) => (
          <View key={m.muscle} style={large ? s.stacked : s.row}>
            <Body style={large ? undefined : s.muscle}>
              {m.label}
              {large && <Text style={s.bold}> {m.sets}</Text>}
            </Body>
            <View style={[s.track, large ? s.wide : s.fill, { backgroundColor: colors.line }]}>
              <View style={[s.range, { left: `${m.from}%`, right: `${100 - m.to}%`, borderColor: colors.muted }]} />
              <View style={[s.done, { width: `${m.done}%`, backgroundColor: STATE_COLOR[m.state] }]} />
            </View>
            {!large && <Body style={[s.bold, s.sets]}>{m.sets}</Body>}
          </View>
        ))}
      </View>
      <View style={s.key}>
        <View style={[s.keyBox, { borderColor: colors.muted }]} />
        <Text style={[s.small, { color: colors.muted }]}>the range that works{block.none.length > 0 && `. No sets: ${block.none.join(", ").toLowerCase()}`}</Text>
      </View>
    </>
  );
}

function Session({ block, onSession }: { block: SessionBlock; onSession: ChatBlockProps["onSession"] }) {
  // The chat is older than the plan can be by now.
  const there = usePlans().some((p) => p.id === block.planId && p.sessions.some((x) => x.id === block.sessionId));
  return (
    <>
      <Kind>{block.plan}</Kind>
      <Name>{block.name}</Name>
      <View style={s.lines}>
        <SessionLines exercises={block.exercises} note={block.weightNote} />
      </View>
      {there && (
        <View style={s.link}>
          <TextButton label="Open the session" onPress={() => onSession(block.planId, block.sessionId, block.week ?? undefined)} />
        </View>
      )}
    </>
  );
}

function Kind({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[s.kind, { color: colors.muted }]}>{children}</Text>;
}

function Name({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[s.name, { color: colors.fg }]}>{children}</Text>;
}

function Big({ value, children }: { value: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={s.big}>
      <Text style={[s.number, { color: colors.fg }]}>
        {value}
        <Text style={s.unit}> kg</Text>
      </Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 14, overflow: "hidden" },
  text: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, overflow: "hidden" },
  kind: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 17 },
  name: { fontFamily: fonts.displayBlack, fontSize: 26, lineHeight: 29, textTransform: "uppercase" },
  big: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4, marginTop: 4, marginBottom: 6 },
  number: { fontFamily: fonts.displayBlack, fontSize: 46, lineHeight: 50, fontVariant: ["tabular-nums"] },
  unit: { fontSize: 20 },
  bold: { fontFamily: fonts.bodyBold },
  gain: { alignSelf: "center", transform: [{ rotate: "-3deg" }] },
  // The chart measures itself first; its place is kept so the thread does not grow a second time.
  chart: { minHeight: TREND_BOX },
  link: { flexDirection: "row", marginLeft: -10, marginTop: 4, marginBottom: -8 },
  lines: { marginTop: 4 },
  rows: { gap: 6, marginTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  stacked: { gap: 2 },
  muscle: { width: 88 },
  fill: { flex: 1 },
  wide: { alignSelf: "stretch" },
  track: { height: 18, borderRadius: 5 },
  range: { position: "absolute", top: 0, bottom: 0, borderWidth: 1.5, borderRadius: 5 },
  done: { position: "absolute", top: 5, left: 0, height: 8, borderRadius: 3 },
  sets: { minWidth: 28, textAlign: "right", fontVariant: ["tabular-nums"] },
  key: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 10 },
  keyBox: { width: 22, height: 12, marginTop: 4, borderWidth: 1.5, borderRadius: 5 },
  small: { flex: 1, fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20 },
});
