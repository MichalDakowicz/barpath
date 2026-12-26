import { brights, checkLlmForm, CLAUDE_MODELS_LINE, CLAUDE_PROVIDER, DEFAULT_LLM_PROVIDER, ink, llmErrorMessage, llmProvider, LLM_PROVIDERS, type LlmKeyInfo } from "@barpath/core";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { LlmCallError, saveLlmKey } from "../lib/llm";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Pills } from "./Pills";
import { Body, Label } from "./Type";

const PROVIDER_OPTIONS = LLM_PROVIDERS.map((p) => ({ id: p.id, label: p.label }));

function Field(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; secret?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={s.field}>
      <Label>{props.label}</Label>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor={colors.muted}
        secureTextEntry={props.secret}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        importantForAutofill="no"
        style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
      />
    </View>
  );
}

/** Pick a provider, follow its steps, paste the key. The key lives in this form only until it is saved. */
export function LlmKeyForm({ saved, onSaved }: { saved: LlmKeyInfo[]; onSaved: () => void }) {
  const [provider, setProvider] = useState(DEFAULT_LLM_PROVIDER);
  // Null until typed in: then the field follows the saved key's model, which can change above.
  const [typed, setTyped] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const preset = llmProvider(provider)!;
  const claude = provider === CLAUDE_PROVIDER;
  const existing = saved.find((k) => k.provider === provider);
  const model = typed ?? (claude ? preset.model : (existing?.model ?? preset.model));

  function pick(id: string) {
    const had = saved.find((k) => k.provider === id);
    setProvider(id);
    setTyped(null);
    setBaseUrl(had?.base_url ?? "");
    setKey("");
    setError(null);
  }

  async function save() {
    const problem = checkLlmForm({ provider, baseUrl, model, key });
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await saveLlmKey({ provider, baseUrl: preset.baseUrl ?? baseUrl.trim(), model, key });
      setKey("");
      setTyped(null);
      onSaved();
    } catch (e) {
      setError(llmErrorMessage(e instanceof LlmCallError ? e.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.form}>
      <Pills label="Provider" options={PROVIDER_OPTIONS} value={provider} onChange={pick} />

      <View style={s.steps}>
        {preset.steps.map((step, i) => (
          <Body key={step}>
            {i + 1}. {step}
          </Body>
        ))}
        {preset.keyUrl && (
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(preset.keyUrl!)} hitSlop={8}>
            <Text style={s.link}>Open {new URL(preset.keyUrl).hostname} ↗</Text>
          </Pressable>
        )}
      </View>

      {preset.warning && (
        <View style={s.alert} accessibilityRole="alert">
          <Text style={s.alertText}>{preset.warning}</Text>
        </View>
      )}

      {preset.baseUrl === null && <Field label="Base URL" value={baseUrl} onChange={setBaseUrl} placeholder="https://api.example.com/v1" />}
      {claude ? <Label>{CLAUDE_MODELS_LINE}</Label> : <Field label="Model" value={model} onChange={setTyped} />}
      <Field label={existing ? "New key" : "API key"} value={key} onChange={setKey} secret placeholder={existing ? `Replaces the key ending ${existing.key_last4}` : "Paste it here"} />

      {error && (
        <Text style={s.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <Button label={busy ? "Saving…" : existing ? "Replace key" : "Save key"} variant="primary" disabled={busy || !key.trim()} onPress={() => void save()} />
      <Label>Encrypted on the server. Neither this app nor the website can read it back.</Label>
    </View>
  );
}

const s = StyleSheet.create({
  form: { gap: 14 },
  steps: { gap: 6 },
  link: { fontFamily: fonts.bodyBold, fontSize: 16, color: brights.orange, textDecorationLine: "underline" },
  alert: { backgroundColor: brights.yellow, borderWidth: 2, borderColor: ink.outline, borderRadius: 12, padding: 12 },
  alertText: { color: ink.onBright, fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21 },
  field: { gap: 8 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bodySemi, fontSize: 16 },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
});
