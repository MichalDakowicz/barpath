import { GYM_TEMPLATES, kg, type GymTemplate } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { addGym, useGyms } from "../lib/gyms";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { ListRow } from "../ui/ListRow";
import { Screen } from "../ui/Screen";
import { Segmented } from "../ui/Segmented";
import { Body, Title } from "../ui/Type";

/** Your gyms: which one you're at, and a template to start a new one. */
export function Gyms({ onOpen }: { onOpen: (id: string) => void }) {
  const gyms = useGyms();
  const [adding, setAdding] = useState(false);

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Profile", "Gyms"]} />
        <Title>Your gyms</Title>
        <Body>Plate math and warm-ups use the gym you're at.</Body>
      </View>
      <View>
        {gyms.map((g, i) => (
          <ListRow
            key={g.id}
            divider={i > 0}
            title={`${g.active ? "● " : ""}${g.name}`}
            subtitle={[g.active ? "Here now" : null, g.bars.length ? `${kg(g.bars[0]!)} kg bar` : "No barbell", g.dumbbells ? `dumbbells to ${kg(g.dumbbells.max)}` : null].filter(Boolean).join(" · ")}
            onPress={() => onOpen(g.id)}
          />
        ))}
      </View>
      {adding ? (
        <Section title="Start from">
          <Segmented<GymTemplate | "">
            label="Template"
            value=""
            options={GYM_TEMPLATES.map((t) => ({ value: t.id, label: t.label, hint: t.hint }))}
            onChange={(t) => {
              if (!t) return;
              setAdding(false);
              onOpen(addGym(t).id);
            }}
          />
        </Section>
      ) : (
        <Button label="Add a gym" onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
});
