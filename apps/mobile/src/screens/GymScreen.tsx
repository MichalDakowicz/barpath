import { BAR_WEIGHTS, EQUIPMENT, EQUIPMENT_LABEL, kg, PLATE_SIZES, PLENTY, setPlateCount, type Gym } from "@barpath/core";
import { Alert, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { deleteGym, saveGym, setActiveGym, useGyms } from "../lib/gyms";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { NumField } from "../ui/NumField";
import { Screen } from "../ui/Screen";
import { Body, Label, Title } from "../ui/Type";

/** One gym: bars, plate counts, dumbbells, machine stacks, equipment. */
export function GymScreen({ id, onGone }: { id: string; onGone: () => void }) {
  const { colors } = useTheme();
  const gym = useGyms().find((g) => g.id === id);
  if (!gym) return null;
  const set = (p: Partial<Gym>) => saveGym({ ...gym, ...p });
  const count = (size: number) => gym.plates.find((p) => p.kg === size)?.count ?? 0;

  function remove() {
    Alert.alert(`Delete ${gym!.name}?`, "Your logged sets stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => (deleteGym(gym!.id), onGone()) },
    ]);
  }

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Gyms", gym.active ? "Here now" : "Not active"]} />
        <Title>{gym.name}</Title>
        {!gym.active && <Button label="I'm training here" variant="primary" onPress={() => setActiveGym(gym.id)} />}
      </View>

      <Section title="Name">
        <TextInput
          accessibilityLabel="Gym name"
          defaultValue={gym.name}
          maxLength={60}
          onEndEditing={(e) => e.nativeEvent.text.trim() && set({ name: e.nativeEvent.text.trim() })}
          style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
        />
      </Section>

      <Section title="Bars" hint="first is the usual one">
        <View style={s.chips}>
          {BAR_WEIGHTS.map((w) => (
            <Chip
              key={w}
              label={`${w} kg${gym.bars[0] === w ? " · usual" : ""}`}
              on={gym.bars.includes(w)}
              onPress={() => set({ bars: gym.bars.includes(w) ? gym.bars.filter((b) => b !== w) : [...gym.bars, w] })}
            />
          ))}
        </View>
      </Section>

      {gym.bars.length > 0 && (
        <Section title="Plates" hint={`both sides · ${PLENTY} = plenty`}>
          {PLATE_SIZES.map((size) => (
            <View key={size} style={[s.plate, { borderColor: colors.line, opacity: count(size) ? 1 : 0.5 }]}>
              <Text style={[s.plateKg, { color: colors.fg }]}>{kg(size)} kg</Text>
              <Button label="−" onPress={() => set({ plates: setPlateCount(gym.plates, size, count(size) - 2) })} />
              <Text style={[s.count, { color: colors.fg }]}>{count(size) >= PLENTY ? "lots" : count(size)}</Text>
              <Button label="+" onPress={() => set({ plates: setPlateCount(gym.plates, size, count(size) + 2) })} />
            </View>
          ))}
        </Section>
      )}

      <Section title="Dumbbells">
        <View style={s.toggle}>
          <Body>Has dumbbells</Body>
          <Switch value={gym.dumbbells !== null} onValueChange={(on) => set({ dumbbells: on ? { min: 2, max: 30, step: 2 } : null })} />
        </View>
        {gym.dumbbells && (
          <View style={s.fields}>
            {(["min", "max", "step"] as const).map((k) => (
              <View key={k} style={s.field}>
                <Label>{k}, kg</Label>
                <NumField label={`Dumbbell ${k}`} value={gym.dumbbells![k]} min={0.5} max={200} onChange={(v) => v !== undefined && set({ dumbbells: { ...gym.dumbbells!, [k]: v } })} />
              </View>
            ))}
          </View>
        )}
      </Section>

      <Section title="Machines">
        <View style={s.toggle}>
          <Body>Has machine stacks</Body>
          <Switch value={gym.stackStep !== null} onValueChange={(on) => set({ stackStep: on ? 5 : null })} />
        </View>
        {gym.stackStep !== null && (
          <View style={s.field}>
            <Label>Stack step, kg</Label>
            <NumField label="Stack step" value={gym.stackStep} min={0.5} max={25} onChange={(v) => v !== undefined && set({ stackStep: v })} />
          </View>
        )}
      </Section>

      <Section title="Equipment">
        <View style={s.chips}>
          {EQUIPMENT.map((e) => (
            <Chip
              key={e}
              label={EQUIPMENT_LABEL[e]}
              on={gym.equipment.includes(e)}
              onPress={() => set({ equipment: gym.equipment.includes(e) ? gym.equipment.filter((x) => x !== e) : [...gym.equipment, e] })}
            />
          ))}
        </View>
      </Section>

      <Button label="Delete gym" onPress={remove} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 10, paddingTop: 8 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.bodySemi, fontSize: 17 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  plate: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4, borderBottomWidth: 1 },
  plateKg: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 16 },
  count: { width: 48, textAlign: "center", fontFamily: fonts.displayBlack, fontSize: 22 },
  toggle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  fields: { flexDirection: "row", gap: 10 },
  field: { flex: 1, gap: 6 },
});
