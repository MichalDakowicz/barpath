import { brights, ink } from "@barpath/core";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { Enter } from "./Enter";

/** A coach row: the "C" at the start of a turn, then everything on one left edge. */
export function CoachRow({ lead, enter = false, children }: { lead: boolean; enter?: boolean; children: ReactNode }) {
  return (
    <Enter on={enter}>
      <View style={[s.row, lead && s.lead]}>
        <View style={s.gutter}>
          {lead && (
            <View style={s.mark} accessible accessibilityLabel="Coach">
              <Text style={s.letter} maxFontSizeMultiplier={1}>
                C
              </Text>
            </View>
          )}
        </View>
        <View style={s.body}>{children}</View>
      </View>
    </Enter>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row" },
  lead: { marginTop: 6 },
  gutter: { width: 38 },
  mark: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: ink.outline, backgroundColor: brights.blue, alignItems: "center", justifyContent: "center", marginTop: -1 },
  letter: { fontFamily: fonts.displayBlack, fontSize: 15, lineHeight: 19, color: ink.onDeep, includeFontPadding: false },
  body: { flex: 1, minWidth: 0, gap: 12 },
});
