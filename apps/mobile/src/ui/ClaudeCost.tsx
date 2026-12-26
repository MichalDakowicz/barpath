import { brights, claudeLimitText, claudeUsageView, ink, parseClaudeLimit, type ClaudeUsage } from "@barpath/core";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { claudeUsage, setClaudeLimit } from "../lib/llm";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Body, Label } from "./Type";

/** This month's Claude cost under the saved key, and the monthly limit. Hidden when the server cannot report it. */
export function ClaudeCost() {
  const { colors } = useTheme();
  const [usage, setUsage] = useState<ClaudeUsage | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const u = await claudeUsage();
      setUsage(u);
      if (u) setDraft(claudeLimitText(u));
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    const limit = parseClaudeLimit(draft);
    if ("error" in limit) return setError(limit.error);
    setBusy(true);
    setError(null);
    try {
      await setClaudeLimit(limit.usd);
      // Shown at once, so a failed reload cannot leave the old limit on screen.
      setUsage((u) => u && { ...u, limit: Math.round(limit.usd * 1_000_000) });
      setDraft(String(limit.usd));
    } catch {
      setError("Couldn't save the limit. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (failed) {
    return (
      <View style={s.root}>
        <Text style={s.error} accessibilityRole="alert">
          Couldn't load this month's cost.
        </Text>
        <Button label="Retry" onPress={() => void load()} />
      </View>
    );
  }
  if (usage === null) return null;
  if (!usage) return <Label>Loading this month's cost…</Label>;
  const view = claudeUsageView(usage);

  return (
    <View style={[s.root, { borderColor: colors.edge }]}>
      <Text style={[s.spent, { color: colors.fg }]}>{view.spent}</Text>
      <View style={[s.track, { backgroundColor: colors.edge }]} importantForAccessibility="no-hide-descendants">
        <View style={[s.fill, { width: `${view.fraction * 100}%`, backgroundColor: view.paused ? brights.red : brights.orange }]} />
      </View>
      {view.split && <Body>{view.split}</Body>}
      <Label>An estimate. Months are counted in UTC.</Label>
      {view.paused && (
        <View style={s.alert} accessibilityRole="alert">
          <Text style={s.alertText}>{view.paused}</Text>
        </View>
      )}
      <Label>Monthly limit ($)</Label>
      <View style={s.row}>
        <TextInput
          value={draft}
          onChangeText={(v) => {
            setDraft(v);
            setError(null);
          }}
          keyboardType="decimal-pad"
          accessibilityLabel="Monthly limit in dollars"
          importantForAutofill="no"
          style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
        />
        <Button label={busy ? "Saving…" : "Save limit"} disabled={busy || draft === claudeLimitText(usage)} onPress={() => void save()} />
      </View>
      {error && (
        <Text style={s.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 8, paddingTop: 8 },
  spent: { fontFamily: fonts.bodyBold, fontSize: 17 },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8 },
  alert: { backgroundColor: brights.yellow, borderWidth: 2, borderColor: ink.outline, borderRadius: 12, padding: 12 },
  alertText: { color: ink.onBright, fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  input: { flex: 1, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bodySemi, fontSize: 16 },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
});
