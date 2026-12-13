import { MUSCLE_LABEL, MUSCLES, type Checkin, type Muscle, type Score } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAsksSleep, type CheckinAnswers } from "../lib/checkin";
import { Button } from "./Button";
import { Card } from "./Card";
import { Chip } from "./Chip";
import { IconButton } from "./IconButton";
import { ScaleRow } from "./ScaleRow";
import { SleepStepper } from "./SleepStepper";
import { H2, Label } from "./Type";

interface CheckinFormProps {
  /** Today's saved check-in when editing it. */
  saved: Checkin | undefined;
  /** Yesterday's trained muscles, listed first even before they are rated. */
  trained: readonly Muscle[];
  /** Scores to start trained rows from when the saved check-in has none: answers given as feedback. */
  given?: Partial<Record<Muscle, Score>>;
  onSave: (answers: CheckinAnswers) => void;
  /** The ✕: hides the card for the day, or closes the editor. */
  onClose: () => void;
  closeLabel: string;
}

/** The full morning card: stress, fatigue, soreness rows and "Anything else sore?" chips. */
export function CheckinForm({ saved, trained, given, onSave, onClose, closeLabel }: CheckinFormProps) {
  const asksSleep = useAsksSleep();
  const [stress, setStress] = useState(saved?.stress);
  const [fatigue, setFatigue] = useState(saved?.fatigue);
  const [sleepH, setSleepH] = useState(saved?.sleepH);
  const [scores, setScores] = useState<Partial<Record<Muscle, Score>>>({ ...given, ...saved?.soreness });
  // Rows: yesterday's trained muscles, then the ones added with the chips.
  const [extra, setExtra] = useState<Muscle[]>(() => MUSCLES.filter((m) => !trained.includes(m) && saved?.soreness[m] !== undefined));
  const rows = MUSCLES.filter((m) => trained.includes(m) || extra.includes(m));

  const rate = (m: Muscle, v: Score | undefined) => setScores((s) => ({ ...s, [m]: v }));
  const drop = (m: Muscle) => {
    setExtra((r) => r.filter((x) => x !== m));
    rate(m, undefined);
  };
  /** An extra muscle's row goes away at "none" (1); a trained muscle keeps it, since 1 is an answer there. */
  const change = (m: Muscle, v: Score | undefined) => (v === 1 && !trained.includes(m) ? drop(m) : rate(m, v));

  const soreness = Object.fromEntries(rows.flatMap((m) => (scores[m] !== undefined ? [[m, scores[m]]] : []))) as Checkin["soreness"];
  const answered = stress !== undefined || fatigue !== undefined || sleepH !== undefined || Object.keys(soreness).length > 0;

  return (
    <Card>
      <View style={s.head}>
        <H2 style={s.title}>Morning check-in</H2>
        <IconButton icon="✕" label={closeLabel} onPress={onClose} />
      </View>
      <ScaleRow label="Stress" ends={["calm", "wired"]} value={stress} onChange={setStress} />
      <ScaleRow label="Fatigue" ends={["fresh", "wrecked"]} value={fatigue} onChange={setFatigue} />
      {rows.map((m) => (
        <ScaleRow key={m} label={`${MUSCLE_LABEL[m]} soreness`} ends={["none", "very"]} value={scores[m]} onChange={(v) => change(m, v)} />
      ))}
      <Label>Anything else sore?</Label>
      <View style={s.chips}>
        {MUSCLES.filter((m) => !trained.includes(m)).map((m) => (
          <Chip key={m} label={MUSCLE_LABEL[m]} on={extra.includes(m)} accessibilityLabel={`${MUSCLE_LABEL[m]} sore`} onPress={() => (extra.includes(m) ? drop(m) : setExtra((r) => [...r, m]))} />
        ))}
      </View>
      {(asksSleep === true || sleepH !== undefined) && <SleepStepper hours={sleepH} onChange={setSleepH} />}
      <View style={s.actions}>
        <Button variant="primary" label="Save" disabled={!answered} onPress={() => onSave({ stress, fatigue, soreness, sleepH })} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actions: { flexDirection: "row", paddingTop: 4 },
});
