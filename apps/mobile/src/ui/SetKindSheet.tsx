import { brights, SET_KINDS, setKindInfo, type SetKind } from "@barpath/core";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

interface SetKindSheetProps {
  /** The set being changed; null hides the sheet. */
  kind: SetKind | undefined | null;
  /** Shown on the normal row, so it reads like the set column ("1"). */
  number: string;
  onPick: (kind: SetKind) => void;
  /** Omit to hide "Remove set" (a set already logged is undone with its ✓ instead). */
  onRemove?: () => void;
  /** Shown for the next set to log: save it as skipped. */
  onSkip?: () => void;
  onClose: () => void;
}

/** Bottom sheet from the set column: warm-up, normal, failure, drop, cool-down, or remove. */
export function SetKindSheet({ kind, number, onPick, onRemove, onSkip, onClose }: SetKindSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const current = kind === null ? null : setKindInfo(kind).kind;

  return (
    <Modal visible={kind !== null} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { backgroundColor: colors.surface, borderColor: colors.edge, paddingBottom: insets.bottom + 12 }]}>
        <Text style={[s.title, { color: colors.muted }]}>Set type</Text>
        {SET_KINDS.map((k) => (
          <Pressable
            key={k.kind}
            accessibilityRole="radio"
            accessibilityState={{ checked: current === k.kind }}
            onPress={() => onPick(k.kind)}
            style={[s.row, current === k.kind && { backgroundColor: colors.line }]}
          >
            <Text style={[s.letter, { color: k.accent ? brights[k.accent] : colors.fg }]}>{k.letter ?? number}</Text>
            <Text style={[s.name, { color: colors.fg }]}>{k.name}</Text>
          </Pressable>
        ))}
        {onSkip && (
          <Pressable accessibilityRole="button" onPress={onSkip} style={s.row}>
            <Text style={[s.letter, { color: colors.muted }]}>–</Text>
            <Text style={[s.name, { color: colors.fg }]}>Skip set</Text>
          </Pressable>
        )}
        {onRemove && (
          <Pressable accessibilityRole="button" onPress={onRemove} style={s.row}>
            <Text style={[s.letter, { color: brights.red }]}>✕</Text>
            <Text style={[s.name, { color: brights.red }]}>Remove set</Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { borderTopWidth: 2, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 12, paddingTop: 14 },
  title: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: 12, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 18, minHeight: 56, paddingHorizontal: 12, borderRadius: 12 },
  letter: { width: 24, textAlign: "center", fontFamily: fonts.displayBlack, fontSize: 24 },
  name: { fontFamily: fonts.bodySemi, fontSize: 18 },
});
