import { useCallback } from "react";
import { View } from "react-native";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { LlmKeys } from "../LlmKeys";
import { controls, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

export function KeyStep({ flow }: { flow: OnboardingFlow }) {
  const { setHasKey } = flow;
  const onLoaded = useCallback((keys: unknown[]) => setHasKey(keys.length > 0), [setHasKey]);

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.key}</Say>
      <LlmKeys onLoaded={onLoaded} />
      <StepButtons label="Continue" disabled={!flow.hasKey} onNext={() => flow.next()} onSkip={flow.skip} skipLabel="Later" />
    </View>
  );
}
