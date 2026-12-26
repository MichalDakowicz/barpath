import { cycleWeeks, exerciseById, liftLookups, move, prescribe, previousLabels, removeExercise, removeSession, restFor, updateExercise, updateSession, weekAt, type PlanSession, type PlateStock } from "@barpath/core";
import { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { useRound } from "../lib/cycle";
import { savePlan, usePlans } from "../lib/plans";
import { useSets } from "../lib/sets";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { AddButton } from "../ui/AddButton";
import { Empty, Eyebrow } from "../ui/Bits";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { RestStepper } from "../ui/RestStepper";
import { Screen } from "../ui/Screen";
import { SetTable } from "../ui/SetTable";
import { Body } from "../ui/Type";
import { WeekPicker } from "../ui/WeekPicker";
import { WeekPreview } from "../ui/WeekPreview";

interface SessionEditorProps {
  planId: string;
  sessionId: string;
  /** The week of the cycle it opens at, from 0; without it, the template. */
  startWeek?: number;
  onAddExercise: () => void;
  onDone: () => void;
  bar: number;
  plates: readonly PlateStock[];
}

/** One session's page: every exercise with its planned sets and last time beside them. */
export function SessionEditor({ planId, sessionId, startWeek, onAddExercise, onDone, bar, plates }: SessionEditorProps) {
  const { colors } = useTheme();
  const sets = useSets();
  const round = useRound(bar, plates);
  const [picked, setWeek] = useState<number | null>(startWeek ?? null);
  const lookups = useMemo(() => liftLookups(sets), [sets]);
  const plan = usePlans().find((p) => p.id === planId);
  const session = plan?.sessions.find((x) => x.id === sessionId);
  if (!plan || !session) return null;
  const blocks = plan.blocks ?? [];
  // A week that a shorter cycle no longer has goes back to the template.
  const week = picked !== null && picked < cycleWeeks(blocks) ? picked : null;
  if (picked !== null && week === null) setWeek(null);
  const at = week === null ? null : weekAt(blocks, week);
  const save = (next: PlanSession) => savePlan(updateSession(plan, session.id, () => next));

  function confirm(title: string, message: string, action: string, onYes: () => void) {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: action, style: "destructive", onPress: onYes },
    ]);
  }

  return (
    <Screen dense>
      <View style={s.head}>
        <Eyebrow items={[plan.name, "Session"]} />
        <TextInput
          accessibilityLabel="Session name"
          defaultValue={session.name}
          maxLength={40}
          onEndEditing={(e) => {
            const name = e.nativeEvent.text.trim();
            if (name && name !== session.name) save({ ...session, name });
          }}
          style={[s.title, { color: colors.fg, borderColor: colors.line }]}
        />
      </View>

      {blocks.length > 0 && <WeekPicker blocks={blocks} value={week} onChange={setWeek} />}

      {at ? (
        <>
          <WeekPreview session={prescribe(session, at.block.kind, at.week, { round, ...lookups })} />
          <Body>Computed from the template. Switch to Template to edit.</Body>
        </>
      ) : session.exercises.length === 0 ? (
        <Empty>
          <Body>No exercises yet. Add one, then set its weights and reps.</Body>
        </Empty>
      ) : (
        <View>
          {session.exercises.map((e, i) => {
            const name = exerciseById(e.exerciseId)?.name ?? e.exerciseId;
            return (
              <View key={`${e.exerciseId}-${i}`} style={[s.exercise, i > 0 && { borderTopWidth: 1.5, borderColor: colors.line }]}>
                <View style={s.exHead}>
                  <Text style={[s.exName, { color: colors.fg }]} numberOfLines={1}>
                    {name}
                  </Text>
                  <IconButton icon="↑" label={`Move ${name} up`} disabled={i === 0} onPress={() => save({ ...session, exercises: move(session.exercises, i, -1) })} />
                  <IconButton icon="↓" label={`Move ${name} down`} disabled={i === session.exercises.length - 1} onPress={() => save({ ...session, exercises: move(session.exercises, i, 1) })} />
                  <IconButton
                    icon="✕"
                    label={`Remove ${name}`}
                    onPress={() => confirm("Remove exercise?", `${name} and its sets.`, "Remove", () => save(removeExercise(session, i)))}
                  />
                </View>
                <RestStepper name={name} seconds={restFor(e)} onChange={(rest) => save(updateExercise(session, i, (x) => ({ ...x, rest })))} />
                <SetTable exercise={e} previous={previousLabels(sets, e.exerciseId)} onChange={(next) => save(updateExercise(session, i, () => next))} />
              </View>
            );
          })}
        </View>
      )}

      {!at && <AddButton label="Exercise" onPress={onAddExercise} />}

      {!at && plan.sessions.length > 1 && (
        <Button
          label="Delete session"
          onPress={() =>
            confirm("Delete session?", `${session.name} and its exercises.`, "Delete", () => {
              savePlan(removeSession(plan, session.id));
              onDone();
            })
          }
        />
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 10, paddingTop: 8 },
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, textTransform: "uppercase", borderBottomWidth: 1.5, paddingVertical: 2 },
  exercise: { gap: 8, paddingVertical: 14 },
  exHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  exName: { flex: 1, fontFamily: fonts.display, fontSize: 24, textTransform: "uppercase" },
});
