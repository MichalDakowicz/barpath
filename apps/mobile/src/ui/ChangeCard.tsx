import { brights, diffSessions, isStale, radius, sessionsOf, withSessions, type CoachChange } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { coach } from "../lib/coach";
import { savePlan, usePlans } from "../lib/plans";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Body, Label } from "./Type";

/** A coach change: a plan proposal to accept or reject, or a change already made that can be undone. */
export function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = usePlans().find((p) => p.id === change.planId);
  const proposed = change.status === "proposed";
  const before = sessionsOf(change.before);
  const lines = change.kind === "plan" ? diffSessions(before, sessionsOf(change.after)) : [];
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

  const swap = (sessions: unknown, status: "applied" | "undone") => async () => {
    if (!plan) throw new Error("plan");
    savePlan(withSessions(plan, sessionsOf(sessions), new Date().toISOString()));
    await coach.setStatus(change.id, status);
  };

  const mark = { added: "+", removed: "−", changed: "~" } as const;
  const markColor = { added: brights.green, removed: brights.red, changed: brights.orange } as const;

  return (
    <View style={[s.card, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      <Label>{change.kind === "plan" ? "Plan change" : "Profile change"}</Label>
      <Body style={s.title}>{change.summary}</Body>
      {lines.map((l, i) => (
        <Text key={i} style={[s.line, { color: colors.fg }]}>
          <Text style={{ color: markColor[l.kind], fontFamily: fonts.bodyBold }}>{mark[l.kind]} </Text>
          <Text style={{ fontFamily: fonts.bodyBold }}>{l.session} </Text>
          {l.text}
        </Text>
      ))}
      {stale && <Label>You edited this plan after the coach proposed this, so it can't be applied. Ask for a new version.</Label>}
      {!plan && change.kind === "plan" && <Label>The plan this was for no longer exists.</Label>}
      {error && <Body style={s.error}>{error}</Body>}
      <View style={s.actions}>
        {proposed && change.kind === "plan" && (
          <>
            <Button variant="primary" label="Accept" disabled={busy || stale || !plan} onPress={() => void run(swap(change.after, "applied"))} />
            <Button label="Reject" disabled={busy} onPress={() => void run(() => coach.setStatus(change.id, "rejected"))} />
          </>
        )}
        {!proposed && change.kind === "plan" && plan && <Button label="Undo" disabled={busy} onPress={() => void run(swap(change.before, "undone"))} />}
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
