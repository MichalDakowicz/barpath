import { brights, EXERCISES, exerciseById, kg, loadOf, localDay, prDraft, prEntry, prOutcome, type PrOutcome, type Profile, type StoredSet } from "@barpath/core";
import { useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import { addSet, getSets, removeSet, updateSet } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Card } from "./Card";
import { DatePicker } from "./DatePicker";
import { LiftPicker } from "./LiftPicker";
import { LiftSearch } from "./LiftSearch";
import { LogPrResult } from "./LogPrResult";
import { PlateInput } from "./PlateInput";
import { Label } from "./Type";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

interface LogPrProps {
  lift: string;
  profile: Profile;
  /** A logged set to change instead of logging a new one. */
  editing?: StoredSet;
  onSaved: (exerciseId: string) => void;
  onClose: () => void;
}

/** Log one lift outside a workout (a max test, a gym PR, an old PR), or fix one, and say what it holds. */
export function LogPr({ lift, profile, editing, onSaved, onClose }: LogPrProps) {
  const today = localDay(new Date());
  const [form, setForm] = useState(() => prDraft(editing ?? null, lift, profile.effort_scale));
  const { plates } = form;
  const setPlates = (p: number[]) => setForm({ ...form, plates: p });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ outcome: PrOutcome; text: string } | null>(null);
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  const ex = exerciseById(form.exerciseId);
  const loaded = !!ex?.barbell && plates.length > 0;
  const scale = profile.effort_scale;

  function save() {
    const r = prEntry({
      exerciseId: form.exerciseId,
      weight: num(form.weight),
      reps: num(form.reps),
      effort: num(form.effort),
      scale,
      day: form.day,
      bodyweight: num(form.bodyweight),
      videoUrl: form.video,
      plates: loaded ? plates : undefined,
      bar: profile.bar_kg,
      keepAt: editing?.at,
    });
    if (!r.ok) return setError(r.error);
    setError(null);
    const stored = editing
      ? { ...r.set, id: editing.id, ...(editing.workoutId ? { workoutId: editing.workoutId } : {}), ...(editing.kind ? { kind: editing.kind } : {}) }
      : addSet(r.set);
    if (editing) updateSet(stored);
    setDone({ outcome: prOutcome(getSets(), stored), text: `${exerciseById(stored.exerciseId)?.name}, ${kg(stored.weight)} kg × ${stored.reps}` });
    onSaved(stored.exerciseId);
  }

  function remove() {
    if (!editing) return;
    Alert.alert("Delete this set?", "It can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          removeSet(editing.id);
          onClose();
        },
      },
    ]);
  }

  if (done) return <LogPrResult {...done} onAgain={editing ? undefined : () => setDone(null)} onClose={onClose} />;

  return (
    <Card style={s.card}>
      <Label>
        {editing ? "Editing · " : "Lift · "}
        {ex?.name}
      </Label>
      <LiftPicker lifts={EXERCISES} value={form.exerciseId} onPick={(exerciseId) => set({ exerciseId })} />
      <LiftSearch label="Other exercise" onPick={(e) => set({ exerciseId: e.id })} />
      <View style={s.row}>
        <Field
          label={loaded ? "Kg · plates" : "Weight, kg"}
          value={loaded ? kg(loadOf(plates, profile.bar_kg)) : form.weight}
          editable={!loaded}
          keyboard="decimal-pad"
          onChange={(weight) => set({ weight })}
        />
        <Field label="Reps" value={form.reps} keyboard="number-pad" onChange={(reps) => set({ reps })} />
        <Field label={scale === "rir" ? "RIR" : "RPE"} value={form.effort} keyboard="decimal-pad" placeholder="–" onChange={(effort) => set({ effort })} />
      </View>
      <Label>Date</Label>
      <DatePicker value={form.day} max={today} onChange={(day) => set({ day })} />
      <View style={s.row}>
        <Field label="Bodyweight, kg" value={form.bodyweight} keyboard="decimal-pad" placeholder="–" onChange={(bodyweight) => set({ bodyweight })} />
      </View>
      <Field label="Video link" value={form.video} keyboard="url" placeholder="https://youtu.be/…" small onChange={(video) => set({ video })} />
      {ex?.barbell && <PlateInput perSide={plates} stock={profile.plates} bar={profile.bar_kg} onChange={setPlates} />}
      {error && <Text style={s.error}>{error}</Text>}
      <View style={s.buttons}>
        <Button label={editing ? "Save changes" : "Save"} variant="primary" onPress={save} />
        <Button label="Cancel" onPress={onClose} />
        {editing && <Button label="Delete" onPress={remove} />}
      </View>
    </Card>
  );
}

interface FieldProps {
  label: string;
  value: string;
  keyboard: KeyboardTypeOptions;
  placeholder?: string;
  editable?: boolean;
  /** Body font instead of the big number font (links). */
  small?: boolean;
  onChange: (v: string) => void;
}

function Field({ label, value, keyboard, placeholder, editable = true, small, onChange }: FieldProps) {
  const { colors } = useTheme();
  return (
    <View style={s.field}>
      <Label>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        editable={editable}
        selectTextOnFocus
        style={[s.input, small && s.small, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.bg, opacity: editable ? 1 : 0.6 }]}
      />
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 12 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  field: { flex: 1, gap: 6 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.display, fontSize: 22 },
  small: { fontFamily: fonts.body, fontSize: 16 },
  buttons: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
});
