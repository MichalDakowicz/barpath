import { addDays, brights, CAL_WEEKDAYS, dayLabel, ink, monthGrid, monthLabel, monthOf, shiftMonth } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Chip } from "./Chip";

/** Field showing the day; tap to open a month calendar below it. Days after `max` can't be picked. */
export function DatePicker({ value, max, onChange }: { value: string; max: string; onChange: (day: string) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthOf(value));
  const latest = monthOf(max);
  const index = (m: { year: number; month: number }) => m.year * 12 + m.month;
  const atEnd = index(month) >= index(latest);
  const nav = (by: number) => setMonth((m) => (index(shiftMonth(m, by)) > index(latest) ? latest : shiftMonth(m, by)));
  const pick = (day: string) => {
    onChange(day);
    setOpen(false);
  };
  const text = value === max ? "Today" : value === addDays(max, -1) ? "Yesterday" : dayLabel(value);

  return (
    <View style={s.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Date: ${dayLabel(value)}`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setMonth(monthOf(value));
          setOpen(!open);
        }}
        style={[s.field, { borderColor: colors.edge, backgroundColor: colors.bg }]}
      >
        <Text style={[s.fieldText, { color: colors.fg }]}>{text}</Text>
      </Pressable>
      {open && (
        <View style={[s.cal, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
          <View style={s.head}>
            <NavBtn label="«" a11y="Previous year" onPress={() => nav(-12)} />
            <NavBtn label="‹" a11y="Previous month" onPress={() => nav(-1)} />
            <Text style={[s.month, { color: colors.fg }]}>{monthLabel(month)}</Text>
            <NavBtn label="›" a11y="Next month" disabled={atEnd} onPress={() => nav(1)} />
            <NavBtn label="»" a11y="Next year" disabled={atEnd} onPress={() => nav(12)} />
          </View>
          <View style={s.week}>
            {CAL_WEEKDAYS.map((d) => (
              <Text key={d} style={[s.dow, { color: colors.muted }]}>{d}</Text>
            ))}
          </View>
          {monthGrid(month).map((week, w) => (
            <View key={w} style={s.week}>
              {week.map((day, i) => {
                if (day === null) return <View key={i} style={s.day} />;
                const on = day === value;
                const off = day > max;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="button"
                    accessibilityLabel={dayLabel(day)}
                    accessibilityState={{ selected: on, disabled: off }}
                    disabled={off}
                    onPress={() => pick(day)}
                    style={[s.day, on && { backgroundColor: brights.orange }, day === max && !on && { borderWidth: 1.5, borderColor: colors.edge }]}
                  >
                    <Text style={[s.dayText, { color: on ? ink.onBright : colors.fg, opacity: off ? 0.3 : 1 }]}>{Number(day.slice(8))}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <View style={s.quick}>
            <Chip label="Today" on={value === max} onPress={() => pick(max)} />
            <Chip label="Yesterday" on={value === addDays(max, -1)} onPress={() => pick(addDays(max, -1))} />
          </View>
        </View>
      )}
    </View>
  );
}

function NavBtn({ label, a11y, disabled, onPress }: { label: string; a11y: string; disabled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} disabled={disabled} onPress={onPress} style={s.nav} hitSlop={4}>
      <Text style={[s.navText, { color: colors.fg, opacity: disabled ? 0.3 : 1 }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 8 },
  field: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, justifyContent: "center" },
  fieldText: { fontFamily: fonts.bodySemi, fontSize: 17 },
  cal: { borderWidth: 2, borderRadius: 18, padding: 10, gap: 2 },
  head: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  month: { flex: 1, textAlign: "center", fontFamily: fonts.displayBlack, fontSize: 20, textTransform: "uppercase" },
  nav: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  navText: { fontFamily: fonts.bodyBold, fontSize: 20 },
  week: { flexDirection: "row" },
  dow: { flex: 1, textAlign: "center", fontFamily: fonts.mono, fontSize: 11, paddingVertical: 4 },
  day: { flex: 1, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dayText: { fontFamily: fonts.bodySemi, fontSize: 16 },
  quick: { flexDirection: "row", gap: 8, marginTop: 8 },
});
