import { acceptLabel, brights, changeLabel, changeName, changeState, ink, isNewPlan, newPlanOf, radius, type CoachChange } from "@barpath/core";
import { memo, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useAnnounce } from "../lib/useAnnounce";
import { useDecision } from "../lib/useDecision";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { ChangeDiff } from "./ChangeDiff";
import { PlanProposal } from "./PlanProposal";
import { TextButton } from "./TextButton";
import { Body } from "./Type";

/** A summary longer than this is a sentence, not a title. */
const LONG_NAME = 60;

/** A coach change: a proposal to accept or turn down, folded to one line with Undo once that is settled. */
export const ChangeCard = memo(function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const { colors } = useTheme();
  const large = useWindowDimensions().fontScale > 1.4;
  const { busy, error, refusal, accept, reject, undo } = useDecision(change, onDone);
  const proposed = change.status === "proposed";
  // Opened or closed by hand; the next change of status folds or unfolds it again.
  const [hand, setHand] = useState<{ status: CoachChange["status"]; open: boolean } | null>(null);
  const open = hand?.status === change.status ? hand.open : proposed;
  const setOpen = (v: boolean) => setHand({ status: change.status, open: v });

  const name = changeName(change);
  const state = changeState(change);
  useAnnounce(`${name}: ${state}`);
  useAnnounce(error);

  const draft = isNewPlan(change) ? newPlanOf(change.after) : null;
  const undoButton = !proposed && change.status !== "undone" && !refusal && <TextButton label={busy === "undo" ? "Undoing…" : "Undo"} disabled={busy !== null} onPress={() => void undo()} />;
  const problem = error && <Body style={[s.problem, { color: colors.fg }]}>{error}</Body>;

  if (!open || change.kind === "profile") {
    const label = (
      <>
        <Text style={[s.state, change.status === "applied" ? s.done : { backgroundColor: colors.line, color: colors.fg }]}>{state}</Text>
        <Body numberOfLines={change.kind === "profile" ? undefined : 2} style={[s.lineName, !large && s.fill]}>
          {name}
        </Body>
      </>
    );
    return (
      <View style={[s.line, { borderColor: colors.line }]}>
        <View style={s.lineRow}>
          {change.kind === "profile" ? (
            <View accessible style={[s.lineText, large && s.stacked]}>
              {label}
            </View>
          ) : (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }} onPress={() => setOpen(true)} style={[s.lineText, large && s.stacked]}>
              {label}
            </Pressable>
          )}
          {undoButton}
        </View>
        {problem}
      </View>
    );
  }

  return (
    <View style={[s.card, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      <View style={s.head}>
        <View style={s.kind}>
          <Text style={[s.kindText, { color: colors.muted }]}>{changeLabel(change)}</Text>
          {!proposed && <Text style={[s.kindText, { color: colors.muted }]}>{state}</Text>}
        </View>
        <Text accessibilityRole="header" style={[name.length > LONG_NAME ? s.long : s.title, { color: colors.fg }]}>
          {name}
        </Text>
      </View>
      {draft ? <PlanProposal draft={draft} /> : !isNewPlan(change) && <ChangeDiff change={change} />}
      {refusal && <Body style={[s.refusal, { color: colors.muted }]}>{refusal}</Body>}
      {problem}
      <View style={s.actions}>
        {proposed ? (
          <>
            {!refusal && (draft || !isNewPlan(change)) && (
              <View style={s.accept}>
                <Button variant="primary" label={busy === "accept" ? "Saving…" : acceptLabel(change)} disabled={busy !== null} onPress={() => void accept()} />
              </View>
            )}
            <View style={s.reject}>
              <Button label={busy === "reject" ? "Saving…" : "No thanks"} disabled={busy !== null} onPress={() => void reject()} />
            </View>
          </>
        ) : (
          <>
            {undoButton}
            <TextButton label="Close" expanded onPress={() => setOpen(false)} />
          </>
        )}
      </View>
    </View>
  );
});

const s = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: radius.card, overflow: "hidden" },
  head: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  kind: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  kindText: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 17 },
  title: { fontFamily: fonts.displayBlack, fontSize: 30, lineHeight: 33, textTransform: "uppercase" },
  long: { fontFamily: fonts.bodyBold, fontSize: 17, lineHeight: 23, marginTop: 4 },
  refusal: { paddingHorizontal: 16, paddingTop: 8 },
  problem: { paddingHorizontal: 16, paddingVertical: 8, fontFamily: fonts.bodySemi },
  // Wraps when large text needs the width.
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 18 },
  accept: { flexGrow: 2 },
  reject: { flexGrow: 1 },
  line: { borderWidth: 1.5, borderRadius: 14 },
  lineRow: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingLeft: 12, paddingRight: 6 },
  lineText: { flex: 1, flexDirection: "row", alignItems: "center", columnGap: 10, minHeight: 44, paddingVertical: 4 },
  stacked: { flexDirection: "column", alignItems: "flex-start", justifyContent: "center" },
  lineName: { fontFamily: fonts.bodySemi },
  fill: { flex: 1 },
  state: { fontFamily: fonts.bodyBold, fontSize: 13, lineHeight: 18, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 7, overflow: "hidden" },
  done: { backgroundColor: brights.green, color: ink.onBright },
});
