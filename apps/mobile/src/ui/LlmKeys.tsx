import { CLAUDE_MODELS_LINE, CLAUDE_PROVIDER, brights, llmErrorMessage, llmProviderLabel, llmTestMessage, type LlmKeyInfo } from "@barpath/core";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { sessionProviders } from "../lib/useCoachChat";
import { listLlmKeys, LlmCallError, removeLlmKey, setLlmModel, testLlmKey } from "../lib/llm";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { ClaudeCost } from "./ClaudeCost";
import { LlmKeyForm } from "./LlmKeyForm";
import { LlmModelSheet } from "./LlmModelSheet";
import { Body, Label } from "./Type";

type Note = { text: string; good: boolean };

/** The user's own AI key for the coach: saved keys with their model, Test and Remove, and the form to add one. */
export function LlmKeys({ onLoaded }: { onLoaded?: (keys: LlmKeyInfo[]) => void }) {
  const { colors } = useTheme();
  const [keys, setKeys] = useState<LlmKeyInfo[] | null>(null);
  const [notes, setNotes] = useState<Record<string, Note | undefined>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await listLlmKeys();
      setKeys(list);
      sessionProviders().setKeys(list);
      onLoaded?.(list);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [onLoaded]);

  useEffect(() => {
    void load();
  }, [load]);

  const note = (provider: string, n: Note | undefined) => setNotes((prev) => ({ ...prev, [provider]: n }));

  async function test(provider: string) {
    setBusy(provider);
    note(provider, undefined);
    try {
      const r = await testLlmKey(provider);
      note(provider, { text: llmTestMessage(r), good: r.ok });
    } catch (e) {
      note(provider, { text: llmErrorMessage(e instanceof LlmCallError ? e.code : undefined), good: false });
    } finally {
      setBusy(null);
    }
  }

  function pickModel(provider: string) {
    note(provider, undefined);
    setPicking(provider);
  }

  async function changeModel(provider: string, model: string) {
    setBusy(provider);
    note(provider, undefined);
    try {
      await setLlmModel(provider, model);
      // Shown at once, so a failed reload cannot leave the old model on screen.
      setKeys((prev) => prev && prev.map((k) => (k.provider === provider ? { ...k, model } : k)));
      setPicking(null);
      note(provider, { text: "Model changed. Press Test to try it.", good: true });
    } catch (e) {
      note(provider, { text: llmErrorMessage(e instanceof LlmCallError ? e.code : undefined), good: false });
    } finally {
      setBusy(null);
    }
  }

  async function remove(provider: string) {
    setBusy(provider);
    try {
      await removeLlmKey(provider);
      await load();
      note(provider, undefined);
    } catch {
      note(provider, { text: "Couldn't remove it. Check your connection and try again.", good: false });
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={s.root}>
      <Body>
        <Text style={s.bold}>Connect your own AI key to switch the coach on.</Text> Without one, Barpath works as a tracker with its algorithms.
      </Body>

      {loadError && <Text style={s.error}>Couldn't load your saved keys.</Text>}

      {keys?.map((k) => (
        <View key={k.provider} style={[s.key, { borderColor: colors.edge }]}>
          <Text style={[s.name, { color: colors.fg }]}>{llmProviderLabel(k.provider)}</Text>
          <Label>
            {k.provider === CLAUDE_PROVIDER ? CLAUDE_MODELS_LINE : k.model} · key ending {k.key_last4}
          </Label>
          {notes[k.provider] && (
            <Text style={[s.note, notes[k.provider]!.good ? { borderLeftColor: brights.green, color: colors.fg } : { color: brights.red }]} accessibilityRole="alert">
              {notes[k.provider]!.text}
            </Text>
          )}
          {k.provider !== CLAUDE_PROVIDER && <Button label="Change model" disabled={busy === k.provider} onPress={() => pickModel(k.provider)} />}
          <View style={s.actions}>
            <View style={s.action}>
              <Button label={busy === k.provider ? "Working…" : "Test"} disabled={busy === k.provider} onPress={() => void test(k.provider)} />
            </View>
            <View style={s.action}>
              <Button label="Remove" disabled={busy === k.provider} onPress={() => void remove(k.provider)} />
            </View>
          </View>
          {k.provider === CLAUDE_PROVIDER && <ClaudeCost />}
          {picking === k.provider && (
            <LlmModelSheet
              saved={k}
              busy={busy === k.provider}
              error={notes[k.provider]?.good === false ? notes[k.provider]!.text : null}
              onPick={(model) => void changeModel(k.provider, model)}
              onClose={() => setPicking(null)}
            />
          )}
        </View>
      ))}

      <LlmKeyForm saved={keys ?? []} onSaved={() => void load()} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 16 },
  bold: { fontFamily: fonts.bodyBold },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
  key: { gap: 8, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  name: { fontFamily: fonts.bodyBold, fontSize: 17 },
  note: { fontFamily: fonts.bodySemi, fontSize: 15, borderLeftWidth: 4, borderLeftColor: "transparent", paddingLeft: 10 },
  actions: { flexDirection: "row", gap: 12, paddingTop: 4 },
  action: { flex: 1 },
});
