import { draftAnswer, maxE1rm, type EffortScale, type MaxDraft } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { Chip } from "../Chip";
import { NumField } from "../NumField";
import { Body, Label } from "../Type";
import { Group } from "./Controls";

const MODES = [
  { id: "1rm", label: "1RM" },
  { id: "reps", label: "Weight × reps" },
  { id: "unknown", label: "I don't know" },
] as const;

interface Props {
  name: string;
  draft: MaxDraft;
  scale: EffortScale;
  onChange: (d: MaxDraft) => void;
}

/** One lift's max: how it is known, the numbers, and the e1RM they add up to as they are typed. */
export function MaxRow({ name, draft, scale, onChange }: Props) {
  const set = (p: Partial<MaxDraft>) => onChange({ ...draft, ...p });
  const answer = draftAnswer(draft, scale);
  const e1rm = answer ? maxE1rm(answer) : undefined;
  const effort = scale === "rir" ? { label: "RIR", min: 0, max: 5 } : { label: "RPE", min: 5, max: 10 };

  return (
    <Group label={name}>
      <View style={s.chips}>
        {MODES.map((m) => (
          <Chip key={m.id} label={m.label} accessibilityLabel={`${name}: ${m.label}`} on={draft.mode === m.id} onPress={() => set({ mode: m.id })} />
        ))}
      </View>
      {draft.mode && draft.mode !== "unknown" && (
        <View style={s.row}>
          <View style={s.cell}>
            <Label>Kg</Label>
            <NumField label={`${name} weight, kg`} value={draft.weight} optional strict min={1} max={1000} onChange={(weight) => set({ weight })} />
          </View>
          {draft.mode === "reps" && (
            <>
              <View style={s.cell}>
                <Label>Reps</Label>
                <NumField label={`${name} reps`} value={draft.reps} optional strict integer min={1} max={12} onChange={(reps) => set({ reps })} />
              </View>
              <View style={s.cell}>
                <Label>{effort.label}</Label>
                <NumField label={`${name} ${effort.label}, optional`} value={draft.effort} optional strict min={effort.min} max={effort.max} onChange={(v) => set({ effort: v })} />
              </View>
            </>
          )}
        </View>
      )}
      {e1rm !== undefined && <Body style={s.live}>e1RM ≈ {Math.round(e1rm)} kg</Body>}
      {draft.mode && draft.mode !== "unknown" && e1rm === undefined && (
        <Label>{draft.mode === "reps" ? `Weight, reps up to 12, and ${effort.label} in halves (optional)` : "Enter the weight in kg"}</Label>
      )}
      {draft.mode === "unknown" && <Body style={s.live}>No problem. Week one calibrates this lift: you pick a weight and Barpath works out your e1RM.</Body>}
    </Group>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", gap: 10 },
  cell: { flex: 1, gap: 6 },
  live: { fontSize: 15, lineHeight: 21 },
});
