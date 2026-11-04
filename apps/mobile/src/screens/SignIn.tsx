import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { signInWithGoogle } from "../lib/auth";
import { Eyebrow } from "../ui/Bits";
import { Button } from "../ui/Button";
import { Logo } from "../ui/Logo";
import { Mega } from "../ui/Mega";
import { Screen } from "../ui/Screen";
import { Body } from "../ui/Type";

export function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPress() {
    setBusy(true);
    setError(null);
    const res = await signInWithGoogle();
    // On success the session listener swaps this screen out.
    if (!res.ok) {
      setBusy(false);
      if (!res.cancelled) setError(res.message ?? "Sign-in failed.");
    }
  }

  return (
    <Screen>
      <Logo />
      <Mega lead="Only limited by your" word="plates." />
      <Body>Log your sets, catch every PR, and train with a coach that knows your maxes better than you do.</Body>
      <View style={s.actions}>
        <Button label={busy ? "Signing in…" : "Continue with Google"} variant="dark" big disabled={busy} onPress={onPress} />
        {error && <Body style={s.error}>{error}</Body>}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  actions: { gap: 12 },
  error: { fontSize: 14 },
});
