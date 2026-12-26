import { brights, COACH_NOTES_COPY as COPY, coachNoteViews, createCoachNotes, type CoachNote, type CoachNoteView } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, StyleSheet, Text, View } from "react-native";
import { supabase } from "../lib/supabase";
import { RETRY_MS } from "../lib/sync";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Badge } from "./Bits";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { Body, Label } from "./Type";

const api = createCoachNotes(supabase);

/** What the coach remembers about the lifter: every note, newest first, each with Delete. */
export function CoachNotes() {
  const { colors } = useTheme();
  const [notes, setNotes] = useState<CoachNote[] | null>(null);
  /** Failed loads in a row; 0 when the notes are there. */
  const [failures, setFailures] = useState(0);
  const [busy, setBusy] = useState(false);
  // Only the newest load counts: a slow one must not bring back a deleted note.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const list = await api.list();
      if (mine !== latest.current) return;
      setNotes(list);
      setFailures(0);
    } catch {
      if (mine === latest.current) setFailures((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A failed load is tried again while the app is open, and right away when it comes back to the foreground.
  useEffect(() => {
    if (!failures) return;
    const timer = setTimeout(() => AppState.currentState === "active" && void load(), RETRY_MS);
    const sub = AppState.addEventListener("change", (s) => s === "active" && void load());
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [failures, load]);

  function retry() {
    setFailures(0);
    void load();
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await api.remove(id);
      // Gone at once, so a failed reload cannot leave it, or a stop sign it cleared, shown wrongly.
      setNotes((prev) => prev && prev.filter((n) => n.id !== id));
      void load();
    } catch {
      Alert.alert("Not deleted", COPY.deleteFailed);
    } finally {
      setBusy(false);
    }
  }

  const confirmDelete = (n: CoachNoteView) =>
    Alert.alert(COPY.deleteTitle, n.deleteText, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove(n.id) },
    ]);

  return (
    <View style={s.root}>
      <Text style={[s.title, { color: colors.fg }]} accessibilityRole="header">
        {COPY.title}
      </Text>
      <Body>{COPY.intro}</Body>

      {failures > 0 && (
        <>
          <Text style={s.error} accessibilityRole="alert">
            {COPY.loadFailed}
          </Text>
          <Button label="Retry" onPress={retry} />
        </>
      )}
      {!notes && !failures && <Label>{COPY.loading}</Label>}
      {notes?.length === 0 && <Body style={{ color: colors.muted }}>{COPY.empty}</Body>}

      {coachNoteViews(notes ?? []).map((n) => (
        <View key={n.id} style={[s.row, { borderColor: colors.line }]}>
          <View style={s.main}>
            <Label>{n.day}</Label>
            {n.open && (
              <View style={s.badge}>
                <Badge>{COPY.open}</Badge>
              </View>
            )}
            <Body>{n.note}</Body>
            {n.open && <Body style={s.bold}>{COPY.openText}</Body>}
          </View>
          <IconButton icon="✕" label={`Delete note: ${n.note}`} disabled={busy} onPress={() => confirmDelete(n)} />
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 12 },
  title: { fontFamily: fonts.bodyBold, fontSize: 17 },
  bold: { fontFamily: fonts.bodyBold },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12, borderBottomWidth: 1.5 },
  main: { flex: 1, gap: 6 },
  badge: { alignSelf: "flex-start" },
});
