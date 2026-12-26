import { brights, ink, llmErrorMessage, llmTestMessage, modelListLine, modelNote, searchModels, typedModel, withCurrent, type LlmKeyInfo, type LlmModel } from "@barpath/core";
import { FlashList } from "@shopify/flash-list";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LlmCallError, llmModels } from "../lib/llm";
import { useKeyboardHeight } from "../lib/useKeyboardHeight";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Label } from "./Type";

interface LlmModelSheetProps {
  saved: LlmKeyInfo;
  busy: boolean;
  /** Why the last pick was not saved. */
  error: string | null;
  onPick: (model: string) => void;
  onClose: () => void;
}

/** The provider's current models, searchable; what is typed can also be used as it is. */
export function LlmModelSheet({ saved, busy, error, onPick, onClose }: LlmModelSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Counted from the navigation bar up, and the sheet reaches below that bar: both are padded.
  const keyboard = useKeyboardHeight();
  const [models, setModels] = useState<LlmModel[] | null>(null);
  const [cut, setCut] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let open = true;
    setProblem(null);
    llmModels(saved.provider).then(
      (r) => {
        if (!open) return;
        if (!r.ok) return setProblem(llmTestMessage(r, saved.provider));
        setModels(r.models);
        setCut(!!r.cut);
      },
      (e) => open && setProblem(llmErrorMessage(e instanceof LlmCallError ? e.code : undefined)),
    );
    return () => void (open = false);
  }, [saved.provider, tries]);

  const all = useMemo(() => models && withCurrent(models, saved.model), [models, saved.model]);
  const hits = useMemo(() => searchModels(all ?? [], query), [all, query]);
  const typed = typedModel(all ?? [], query);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={[s.backdrop, { minHeight: insets.top + 24 }]} onPress={onClose} />
      <View style={[s.sheet, { backgroundColor: colors.surface, borderColor: colors.edge, paddingBottom: keyboard + insets.bottom + 8 }]}>
        <Label>Change model</Label>
        <TextInput
          accessibilityLabel="Search models or type a model id"
          value={query}
          onChangeText={setQuery}
          placeholder="Search, or type a model id"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          importantForAutofill="no"
          style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.bg }]}
        />
        {error && (
          <Text style={s.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        {problem ? (
          <>
            <Text style={s.error} accessibilityRole="alert">
              Couldn't load the models. {problem}
            </Text>
            <Button label="Retry" onPress={() => setTries((n) => n + 1)} />
          </>
        ) : (
          <View accessibilityLiveRegion="polite">
            <Label>{modelListLine(all, hits, cut)}</Label>
          </View>
        )}
        {typed && (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onPick(typed)} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.line }]}>
            <Text style={[s.id, { color: colors.fg }]}>Use “{typed}”</Text>
          </Pressable>
        )}
        <View style={s.list}>
          <FlashList
            // A new search is a new list: kept, it would stay scrolled past the best hits.
            key={query}
            data={hits}
            extraData={busy}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item: m }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: m.id === saved.model, disabled: busy }}
                disabled={busy}
                onPress={() => onPick(m.id)}
                style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.line }]}
              >
                <View style={s.head}>
                  <Text style={[s.id, { color: colors.fg }]}>{m.id}</Text>
                  {m.id === saved.model && <Text style={s.current}>In use</Text>}
                </View>
                {modelNote(m) !== "" && <Text style={[s.note, { color: colors.muted }]}>{modelNote(m)}</Text>}
              </Pressable>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { flex: 8, gap: 10, borderTopWidth: 2, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 16 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.bodySemi, fontSize: 16 },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
  list: { flex: 1 },
  row: { minHeight: 48, justifyContent: "center", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10 },
  id: { flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 16 },
  current: { backgroundColor: brights.yellow, color: ink.onBright, borderWidth: 1.5, borderColor: ink.outline, borderRadius: 6, paddingHorizontal: 8, fontFamily: fonts.bodyBold, fontSize: 13 },
  note: { fontFamily: fonts.body, fontSize: 14 },
});
