import { EXERCISES } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { Eyebrow } from "../ui/Bits";
import { LiftSearch } from "../ui/LiftSearch";
import { ListRow } from "../ui/ListRow";
import { Screen } from "../ui/Screen";
import { Title } from "../ui/Type";

/** Pick the exercise to add to a session. */
export function ExercisePicker({ sessionName, onPick }: { sessionName: string; onPick: (exerciseId: string) => void }) {
  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={[sessionName, "Add exercise"]} />
        <Title>Pick an exercise</Title>
      </View>
      <LiftSearch onPick={(e) => onPick(e.id)} />
      <View>
        {EXERCISES.map((x, i) => (
          <ListRow key={x.id} divider={i > 0} title={x.name} onPress={() => onPick(x.id)} />
        ))}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
});
