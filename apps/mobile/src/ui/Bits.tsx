import { brights, ink } from "@barpath/core";
import { Fragment, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { H2 } from "./Type";

// Small pieces of the web layout: eyebrow, section heading, empty state, badge.

/** Mono kicker with orange slashes: "TODAY / NOT TRAINED YET". */
export function Eyebrow({ items }: { items: string[] }) {
  const { colors } = useTheme();
  return (
    <Text style={[s.eyebrow, { color: colors.muted }]}>
      {items.map((it, i) => (
        <Fragment key={it}>
          {i > 0 && <Text style={{ color: brights.orange }}>{"  /  "}</Text>}
          {it}
        </Fragment>
      ))}
    </Text>
  );
}

/** Section with an H2 and an optional mono hint on the right. */
export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={s.section}>
      <View style={s.head}>
        <H2 style={s.title}>{title}</H2>
        {hint && <Text style={[s.hint, { color: colors.muted }]}>{hint}</Text>}
      </View>
      {children}
    </View>
  );
}

/** Dashed box for "nothing here yet". */
export function Empty({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[s.empty, { borderColor: colors.edge }]}>{children}</View>;
}

/** Yellow pill: "Rep PR", "1RM". */
export function Badge({ children }: { children: string }) {
  return (
    <View style={s.badge}>
      <Text style={s.badgeText}>{children}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  eyebrow: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.7, textTransform: "uppercase" },
  section: { gap: 14 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  title: { flexShrink: 1 },
  hint: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", textAlign: "right", flexShrink: 1 },
  empty: { borderWidth: 2, borderStyle: "dashed", borderRadius: 18, padding: 22, gap: 10 },
  badge: { backgroundColor: brights.yellow, borderColor: ink.outline, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.4, textTransform: "uppercase", color: ink.onBright },
});
