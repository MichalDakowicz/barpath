import { StyleSheet, View } from "react-native";
import { useHealth } from "../../lib/useHealth";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Button } from "../Button";
import { Body } from "../Type";
import { controls } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

/** Offers Health Connect for sleep, HRV and resting heart rate. "No watch" skips without a trace. */
export function WatchStep({ flow }: { flow: OnboardingFlow }) {
  const h = useHealth();

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.watch}</Say>
      {h.connected ? (
        <>
          <Body>Connected. I'll read it each morning.</Body>
          <View style={s.row}>
            <Button variant="primary" label="Continue" onPress={() => flow.next()} />
          </View>
        </>
      ) : (
        <>
          {h.message && <Body>{h.message}</Body>}
          <View style={s.row}>
            <Button variant="primary" label={h.needsInstall ? "Install Health Connect" : "Connect Health Connect"} disabled={h.connecting} onPress={() => void h.connect()} />
            {h.denied && <Button label="Open Health Connect settings" onPress={h.openSettings} />}
            <Button label="No watch" onPress={flow.skip} />
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
