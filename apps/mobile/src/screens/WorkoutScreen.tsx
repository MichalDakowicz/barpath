import { brights, EXERCISES, ink, normalNumber, type EffortScale, type PlateStock, type Workout } from "@barpath/core";
import { useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent, type ScrollViewInstance } from "react-native";
import { useWorkoutSession } from "../hooks/useWorkoutSession";
import { setGymMode, useGymMode } from "../lib/gymMode";
import { useNotes } from "../lib/notes";
import { adjustRestTimer, stopRestTimer, useRestTimer } from "../lib/restTimer";
import type { Field } from "../hooks/useWorkoutRows";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow } from "../ui/Bits";
import { ExercisePeek } from "../ui/ExercisePeek";
import { GymView } from "../ui/GymView";
import { AddButton } from "../ui/AddButton";
import { Chip } from "../ui/Chip";
import { Keypad } from "../ui/Keypad";
import { LiftSearch } from "../ui/LiftSearch";
import { PrToast } from "../ui/PrToast";
import { REST_BAR_HEIGHT, RestBar } from "../ui/RestBar";
import { Screen } from "../ui/Screen";
import { SetKindSheet } from "../ui/SetKindSheet";
import { Title } from "../ui/Type";
import { WorkoutExercise } from "../ui/WorkoutExercise";

const KEYPAD_HEIGHT = 300;
const FIELD_LABEL: Record<Field, string> = { weight: "kg", reps: "reps", effort: "" };

/** The whole workout on one screen: every exercise's set rows, logged with a tap. */
interface WorkoutScreenProps {
  workout: Workout;
  bar: number;
  plates: PlateStock[];
  scale: EffortScale;
  /** The finished workout's id when it kept sets (feedback is asked next), null when it was discarded. */
  onDone: (finished: string | null) => void;
}

export function WorkoutScreen({ workout, bar, plates, scale, onDone }: WorkoutScreenProps) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const w = useWorkoutSession(workout, bar, scale, plates);
  const notes = useNotes();
  const [peek, setPeek] = useState<string | null>(null);
  const rest = useRestTimer();
  const gym = useGymMode();
  const [picking, setPicking] = useState(false);
  const [typing, setTyping] = useState<{ block: number; row: number } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);

  // Keep the tapped row above the keypad that is about to open.
  function focus(block: number, row: number, field: Field, e: GestureResponderEvent) {
    const hidden = e.nativeEvent.pageY - (height - KEYPAD_HEIGHT - 60);
    w.focusField(block, row, field);
    if (hidden > 0) setTimeout(() => scroll.current?.scrollTo({ y: offset.current + hidden, animated: true }), 50);
  }

  function finish() {
    const done = () => {
      const kept = w.setCount > 0;
      w.finish();
      onDone(kept ? workout.id : null);
    };
    if (w.setCount === 0) {
      Alert.alert("Discard workout?", "No sets logged yet, so nothing is saved.", [
        { text: "Keep training", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: done },
      ]);
    } else if (w.setCount < w.plannedCount) {
      Alert.alert("Finish workout?", `${w.plannedCount - w.setCount} planned sets aren't logged. The plan moves on to the next session.`, [
        { text: "Keep training", style: "cancel" },
        { text: "Finish", onPress: done },
      ]);
    } else done();
  }

  const f = w.focus;
  const fb = f ? w.blocks[f.block] : undefined;
  const tb = typing ? w.blocks[typing.block] : undefined;
  const tr = typing && tb ? tb.rows[typing.row] : undefined;

  const openPeek = (exerciseId: string) => {
    w.hide();
    setPeek(exerciseId);
  };

  const head = (
    <View style={s.head}>
      <View style={s.headText}>
        <Eyebrow items={["Workout", `${w.setCount} / ${w.plannedCount} sets`]} />
        <Title numberOfLines={1}>{workout.name}</Title>
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: gym }}
        accessibilityLabel="Gym mode"
        onPress={() => {
          w.hide();
          setGymMode(!gym);
        }}
        style={[s.finish, s.mode, { borderColor: colors.edge, backgroundColor: gym ? brights.yellow : "transparent" }]}
      >
        <Text style={[s.finishText, { color: gym ? ink.onBright : colors.fg }]}>{gym ? "List" : "Gym"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={finish} style={[s.finish, { backgroundColor: colors.fg }]}>
        <Text style={[s.finishText, { color: colors.bg }]}>Finish</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={s.root}>
      {gym ? (
        <>
          <View style={s.gymHead}>{head}</View>
          <GymView w={w} load={{ bar, plates }} notes={notes} restEndsAt={rest.timer?.endsAt ?? null} onPeek={openPeek} onFinish={finish} />
        </>
      ) : (
        <Screen ref={scroll} dense onScroll={(e) => (offset.current = e.nativeEvent.contentOffset.y)}>
          {head}

          {w.blocks.map((b) => (
            <WorkoutExercise
              key={`${b.exerciseId}-${b.index}`}
              block={b}
              scale={scale}
              focused={f?.block === b.index ? f : null}
              display={(row, field) => w.display(b, row, field)}
              onFocus={(row, field, e) => focus(b.index, row, field, e)}
              onLog={() => w.log(b)}
              onUndo={() => w.undo(b)}
              onHint={() => w.applyHint(b)}
              onAddRow={() => w.addRow(b)}
              onRemove={() => w.removeExercise(b)}
              onSetType={(row) => {
                w.hide();
                setTyping({ block: b.index, row });
              }}
              load={{ bar, plates }}
              note={notes.find((n) => n.id === b.exerciseId)?.note ?? ""}
              onWarmups={() => w.addWarmups(b)}
              onPeek={() => openPeek(b.exerciseId)}
            />
          ))}

          {picking ? (
            <View style={s.adding}>
            <LiftSearch
              onPick={(x) => {
                w.addExercise(x.id);
                setPicking(false);
              }}
            />
            <View style={s.chips}>
              {EXERCISES.map((x) => (
                <Chip
                  key={x.id}
                  label={x.name}
                  on={false}
                  onPress={() => {
                    w.addExercise(x.id);
                    setPicking(false);
                  }}
                />
              ))}
            </View>
            </View>
          ) : (
            <AddButton label="Exercise" onPress={() => setPicking(true)} />
          )}
        </Screen>
      )}

      <ExercisePeek exerciseId={peek} workoutId={workout.id} onClose={() => setPeek(null)} />

      <SetKindSheet
        kind={tr ? tr.draft.kind : null}
        number={tb && typing ? normalNumber(tb.labels, typing.row) : ""}
        onPick={(kind) => {
          if (tb && typing) w.setKind(tb, typing.row, kind);
          setTyping(null);
        }}
        onRemove={
          tb && tr && !tr.set && tb.rows.length > 1
            ? () => {
                w.removeRow(tb, typing!.row);
                setTyping(null);
              }
            : undefined
        }
        onSkip={
          tb && tr && !tr.set && typing!.row === tb.done
            ? () => {
                w.skip(tb);
                setTyping(null);
              }
            : undefined
        }
        onClose={() => setTyping(null)}
      />

      <PrToast prs={w.newPrs} bottom={20 + (rest.timer || rest.done ? REST_BAR_HEIGHT : 0)} onDone={w.dismissPrs} />

      <RestBar timer={rest.timer} left={rest.left} done={rest.done} onAdjust={adjustRestTimer} onSkip={stopRestTimer} />

      {f && fb && !gym && (
        <Keypad
          title={`${fb.name} · set ${f.row + 1} · ${FIELD_LABEL[f.field] || scale.toUpperCase()}`}
          step={w.stepLabel()}
          decimals={f.field !== "reps"}
          onKey={w.key}
          onStep={w.step}
          onNext={w.next}
          onHide={w.hide}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  head: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingTop: 4 },
  headText: { flex: 1, gap: 6 },
  finish: { minHeight: 40, paddingHorizontal: 16, borderRadius: 999, justifyContent: "center" },
  mode: { borderWidth: 1.5 },
  gymHead: { paddingHorizontal: 16 },
  finishText: { fontFamily: fonts.bodyBold, fontSize: 15 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  adding: { gap: 12 },
});
