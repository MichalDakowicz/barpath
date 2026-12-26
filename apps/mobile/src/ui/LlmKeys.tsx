import { CLAUDE_MODELS_LINE, CLAUDE_PROVIDER, brights, llmErrorMessage, llmProviderLabel, llmTestMessage, type LlmKeyInfo } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { tellProviders } from "../lib/useCoachChat";
import { listLlmKeys, LlmCallError, removeLlmKey, setLlmModel, testLlmKey } from "../lib/llm";
import { RETRY_MS } from "../lib/sync";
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
  /** Failed loads in a row; 0 when the keys are there. */
  const [failures, setFailures] = useState(0);
  // Only the newest load counts: a slow one must not bring back the list from before a save.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const list = await listLlmKeys();
      if (mine !== latest.current) return;
      setKeys(list);
      tellProviders(list);
      onLoaded?.(list);
      setFailures(0);
    } catch {
      if (mine === latest.current) setFailures((n) => n + 1);
    }
  }, [onLoaded]);

  useEffect(() => {
    void load();
  }, [load]);

  // A failed load is tried again while the app is open, and right away when it comes back to the foreground.
  useEffect(() => {
    if (!failures) return;
    const timer = setTimeout(() => AppState.currentState === "active" && void load(), RETRY_MS);
    const sub = AppState.addEventListener("change", (s) => s === "active" && void load());
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [failures, load]);

  function retry() {
    setFailures(0);
    void load();
  }

  const note = (provider: string, n: Note | undefined) => setNotes((prev) => ({ ...prev, [provider]: n }));

  async function test(provider: string) {
    setBusy(provider);
    note(provider, undefined);
    try {
      const r = await testLlmKey(provider);
      note(provider, { text: llmTestMessage(r, provider), good: r.ok });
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

      {failures > 0 && (
        <>
          <Text style={s.error} accessibilityRole="alert">
            Couldn't load your saved keys. Check your connection and try again.
          </Text>
          <Button label="Retry" onPress={retry} />
        </>
      )}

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
