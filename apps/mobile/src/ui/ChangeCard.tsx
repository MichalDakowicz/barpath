import { brights, changeRefusal, cycleWeeks, DELOAD_SUMMARY_PREFIX, displaySummary, diffSessions, exerciseById, isAdjustmentSummary, isNewPlan, newPlanOf, radius, sessionsOf, type CoachChange } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { coach } from "../lib/coach";
import { onServerPlans, usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Body, Label } from "./Type";

/** The plan change's label: the weekly set adjustments say what they are, a deload most of all. */
const planLabel = (summary: string) => (summary.startsWith(DELOAD_SUMMARY_PREFIX) ? "Deload week" : isAdjustmentSummary(summary) ? "Weekly sets" : "Plan change");

/** A coach change: a plan proposal to accept or reject, or a change already made that can be undone. */
export function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plans = usePlans();
  const isNew = isNewPlan(change);
  const draft = isNew ? newPlanOf(change.after) : null;
  const proposed = change.status === "proposed";
  const lines = change.kind === "plan" && !isNew ? diffSessions(sessionsOf(change.before), sessionsOf(change.after)) : [];
  const refusal = changeRefusal(change, plans);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  // Refused on the server: the plans loaded after it bring the refusal line.
  const settle = () => onServerPlans(() => coach.settlePlan(change));

  const mark = { added: "+", removed: "−", changed: "~" } as const;
  const markColor = { added: brights.green, removed: brights.red, changed: brights.orange } as const;

  return (
    <View style={[s.card, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      <Label>{isNew ? "New plan" : change.kind === "plan" ? planLabel(change.summary) : "Profile change"}</Label>
      <Body style={s.title}>{displaySummary(change.summary)}</Body>
      {lines.map((l, i) => (
        <Text key={i} style={[s.line, { color: colors.fg }]}>
          <Text style={{ color: markColor[l.kind], fontFamily: fonts.bodyBold }}>{mark[l.kind]} </Text>
          <Text style={{ fontFamily: fonts.bodyBold }}>{l.session} </Text>
          {l.text}
        </Text>
      ))}
      {!!draft?.blocks.length && <Body style={s.line}>{cycleWeeks(draft.blocks)}-week strength cycle</Body>}
      {draft?.sessions.map((x) => (
        <Text key={x.id} style={[s.line, { color: colors.fg }]}>
          <Text style={{ color: brights.green, fontFamily: fonts.bodyBold }}>+ </Text>
          <Text style={{ fontFamily: fonts.bodyBold }}>{x.name} </Text>
          {x.exercises.map((e) => exerciseById(e.exerciseId)?.name ?? e.exerciseId).join(", ")}
        </Text>
      ))}
      {refusal && <Label>{refusal}</Label>}
      {error && <Body style={s.error}>{error}</Body>}
      {(proposed || !refusal) && (
        <View style={s.actions}>
          {proposed && change.kind === "plan" && (
            <>
              <Button variant="primary" label="Accept" disabled={busy || refusal !== null || (isNew && !draft)} onPress={() => void run(settle)} />
              <Button label="Reject" disabled={busy} onPress={() => void run(() => onServerPlans(() => coach.rejectPlan(change)))} />
            </>
          )}
          {!proposed && change.kind === "plan" && <Button label="Undo" disabled={busy} onPress={() => void run(settle)} />}
          {change.kind === "profile" && <Button label="Undo" disabled={busy} onPress={() => void run(() => coach.undoProfile(change))} />}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: radius.card, padding: 14, gap: 8 },
  title: { fontFamily: fonts.bodySemi },
  line: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  error: { color: brights.red, fontSize: 14 },
  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap", paddingTop: 4 },
});
