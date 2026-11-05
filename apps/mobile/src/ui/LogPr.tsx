import { brights, EXERCISES, exerciseById, localDay, prEntry, prOutcome, type EffortScale, type PrOutcome } from "@barpath/core";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import { addSet, getSets } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Card } from "./Card";
import { Chip } from "./Chip";
import { Sticker } from "./Sticker";
import { Body, Label } from "./Type";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

interface LogPrProps {
  lift: string;
  scale: EffortScale;
  onSaved: (exerciseId: string) => void;
  onClose: () => void;
}

/** Log one lift outside a workout (a max test, a gym PR, an old PR) and say what it beat. */
export function LogPr({ lift, scale, onSaved, onClose }: LogPrProps) {
  const today = localDay(new Date());
  const yesterday = localDay(new Date(Date.now() - 864e5));
  const [form, setForm] = useState({ exerciseId: lift, weight: "", reps: "1", effort: "", day: today });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ outcome: PrOutcome; text: string } | null>(null);
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });

  function save() {
    const r = prEntry({ exerciseId: form.exerciseId, weight: num(form.weight), reps: num(form.reps), effort: num(form.effort), scale, day: form.day });
    if (!r.ok) return setError(r.error);
    setError(null);
    const stored = addSet(r.set);
    setDone({ outcome: prOutcome(getSets(), stored), text: `${exerciseById(stored.exerciseId)?.name}, ${stored.weight} kg × ${stored.reps}` });
    onSaved(stored.exerciseId);
  }

  if (done) {
    const hit = done.outcome.kind === "pr";
    return (
      <Card style={s.card}>
        {hit && <Sticker style={s.sticker}>New PR!</Sticker>}
        <Label>Saved · {done.text}</Label>
        {done.outcome.kind === "pr" ? (
          done.outcome.lines.map((l) => <Big key={l}>{l}</Big>)
        ) : (
          <Body>{done.outcome.kind === "baseline" ? "First set at this rep count. That's the bar to beat." : "Not a record this time. Logged anyway."}</Body>
        )}
        <View style={s.buttons}>
          <Button label="Log another" variant="primary" onPress={() => setDone(null)} />
          <Button label="Done" onPress={onClose} />
        </View>
      </Card>
    );
  }

  return (
    <Card style={s.card}>
      <Label>Lift</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
        {EXERCISES.map((e) => (
          <Chip key={e.id} label={e.name} on={e.id === form.exerciseId} onPress={() => set({ exerciseId: e.id })} />
        ))}
      </ScrollView>
      <View style={s.row}>
        <Field label="Weight, kg" value={form.weight} keyboard="decimal-pad" autoFocus onChange={(weight) => set({ weight })} />
        <Field label="Reps" value={form.reps} keyboard="number-pad" onChange={(reps) => set({ reps })} />
        <Field label={scale === "rir" ? "RIR" : "RPE"} value={form.effort} keyboard="decimal-pad" placeholder="–" onChange={(effort) => set({ effort })} />
      </View>
      <Label>Date</Label>
      <View style={s.row}>
        <Chip label="Today" on={form.day === today} onPress={() => set({ day: today })} />
        <Chip label="Yesterday" on={form.day === yesterday} onPress={() => set({ day: yesterday })} />
        <Field label="Date" hideLabel value={form.day} keyboard="numbers-and-punctuation" placeholder="YYYY-MM-DD" onChange={(day) => set({ day })} />
      </View>
      {error && <Text style={s.error}>{error}</Text>}
      <View style={s.buttons}>
        <Button label="Save" variant="primary" onPress={save} />
        <Button label="Cancel" onPress={onClose} />
      </View>
    </Card>
  );
}

interface FieldProps {
  label: string;
  hideLabel?: boolean;
  value: string;
  keyboard: KeyboardTypeOptions;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (v: string) => void;
}

function Field({ label, hideLabel, value, keyboard, placeholder, autoFocus, onChange }: FieldProps) {
  const { colors } = useTheme();
  return (
    <View style={s.field}>
      {!hideLabel && <Label>{label}</Label>}
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoFocus={autoFocus}
        selectTextOnFocus
        style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.bg }]}
      />
    </View>
  );
}

function Big({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[s.big, { color: colors.fg }]}>{children}</Text>;
}

const s = StyleSheet.create({
  card: { gap: 12 },
  sticker: { position: "absolute", top: -12, right: 14 },
  chips: { gap: 8 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  field: { flex: 1, gap: 6 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.display, fontSize: 22 },
  buttons: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
  big: { fontFamily: fonts.displayBlack, fontSize: 28, lineHeight: 32 },
});
