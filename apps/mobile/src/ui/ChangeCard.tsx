import { brights, cycleWeeks, DELOAD_SUMMARY_PREFIX, displaySummary, diffSessions, exerciseById, isAdjustmentSummary, isStale, newPlanOf, previousActiveOf, radius, sessionsOf, toPlan, withSessions, type CoachChange } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { coach } from "../lib/coach";
import { deletePlan, savePlan, setActivePlan, usePlans } from "../lib/plans";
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
  const plan = plans.find((p) => p.id === change.planId);
  const isNew = change.kind === "plan" && change.planId === null;
  const draft = isNew ? newPlanOf(change.after) : null;
  const proposed = change.status === "proposed";
  const before = sessionsOf(change.before);
  const lines = change.kind === "plan" && !isNew ? diffSessions(before, sessionsOf(change.after)) : [];
  const stale = change.kind === "plan" && proposed && !!plan && isStale(before, plan);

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

  // A new plan takes the change's id, so undoing it can find and remove it.
  const create = async () => {
    if (!draft) throw new Error("draft");
    savePlan(toPlan({ ...draft, notes: [] }, change.id, new Date().toISOString()));
    setActivePlan(change.id);
    await coach.setStatus(change.id, "applied");
  };
  const remove = async () => {
    const back = previousActiveOf(change.before);
    deletePlan(change.id);
    if (back && plans.some((p) => p.id === back)) setActivePlan(back);
    await coach.setStatus(change.id, "undone");
  };

  const swap = (sessions: unknown, status: "applied" | "undone") => async () => {
    if (!plan) throw new Error("plan");
    savePlan(withSessions(plan, sessionsOf(sessions), new Date().toISOString()));
    await coach.setStatus(change.id, status);
  };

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
      {stale && <Label>You edited this plan after the coach proposed this, so it can't be applied. Ask for a new version.</Label>}
      {!plan && change.kind === "plan" && !isNew && <Label>The plan this was for no longer exists.</Label>}
      {error && <Body style={s.error}>{error}</Body>}
      <View style={s.actions}>
        {proposed && change.kind === "plan" && (
          <>
            <Button variant="primary" label="Accept" disabled={busy || stale || (isNew ? !draft : !plan)} onPress={() => void run(isNew ? create : swap(change.after, "applied"))} />
            <Button label="Reject" disabled={busy} onPress={() => void run(() => coach.setStatus(change.id, "rejected"))} />
          </>
        )}
        {!proposed && change.kind === "plan" && (isNew || plan) && <Button label="Undo" disabled={busy} onPress={() => void run(isNew ? remove : swap(change.before, "undone"))} />}
        {change.kind === "profile" && <Button label="Undo" disabled={busy} onPress={() => void run(() => coach.undoProfile(change))} />}
      </View>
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
