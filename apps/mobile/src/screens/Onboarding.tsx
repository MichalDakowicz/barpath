import { brights, ONBOARDING_STEPS, type OnboardingStep, type Profile } from "@barpath/core";
import { useEffect, useRef } from "react";
import { BackHandler, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { useHealthState } from "../lib/healthState";
import { useKeyboardHeight } from "../lib/useKeyboardHeight";
import { fonts } from "../theme/fonts";
import { useOnboarding, type OnboardingExit, type OnboardingFlow } from "../lib/useOnboarding";
import { AboutStep } from "../ui/onboarding/AboutStep";
import { COACH_SAYS } from "../ui/onboarding/copy";
import { GoalStep } from "../ui/onboarding/GoalStep";
import { GymStep } from "../ui/onboarding/GymStep";
import { KeyStep } from "../ui/onboarding/KeyStep";
import { MaxesStep } from "../ui/onboarding/MaxesStep";
import { PlanStep } from "../ui/onboarding/PlanStep";
import { PrefsStep } from "../ui/onboarding/PrefsStep";
import { Progress } from "../ui/onboarding/Progress";
import { Answer, Say } from "../ui/onboarding/Say";
import { answerText } from "../ui/onboarding/summary";
import { TimeStep } from "../ui/onboarding/TimeStep";
import { WatchStep } from "../ui/onboarding/WatchStep";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";

interface Props {
  userId: string;
  profile: Profile;
  update: (patch: Partial<Profile>) => Promise<boolean>;
  rerun: boolean;
  onDone: (to: OnboardingExit) => void;
}

function Current({ step, flow, scale }: { step: OnboardingStep; flow: OnboardingFlow; scale: Profile["effort_scale"] }) {
  switch (step) {
    case "goal":
      return <GoalStep flow={flow} />;
    case "about":
      return <AboutStep flow={flow} />;
    case "time":
      return <TimeStep flow={flow} />;
    case "gym":
      return <GymStep flow={flow} />;
    case "maxes":
      return <MaxesStep flow={flow} scale={scale} />;
    case "prefs":
      return <PrefsStep flow={flow} />;
    case "watch":
      return <WatchStep flow={flow} />;
    case "key":
      return <KeyStep flow={flow} />;
    case "plan":
      return <PlanStep flow={flow} />;
  }
}

/** First-run setup as a scripted chat with the coach: earlier steps stay above as answered bubbles. */
export function Onboarding({ userId, profile, update, rerun, onDone }: Props) {
  const flow = useOnboarding({ userId, profile, update, rerun, onDone });
  const { state, hasKey } = flow;
  const watch = useHealthState().connected;
  const { step } = state;
  const scroll = useRef<ScrollViewInstance>(null);
  const keyboard = useKeyboardHeight();

  // Back goes one step; on the first step it leaves a re-run and does nothing on a first run.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!flow.back() && rerun) flow.skipSetup();
      return true;
    });
    return () => sub.remove();
  });

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [step]);

  const done = ONBOARDING_STEPS.slice(0, ONBOARDING_STEPS.indexOf(step));

  return (
    <View style={[s.root, { paddingBottom: keyboard }]}>
      <Progress step={step} onSkipSetup={flow.skipSetup} />
      <Screen ref={scroll}>
        <View style={s.chat}>
          {done.map((d) => (
            <View key={d} style={s.chat}>
              <Say>{COACH_SAYS[d]}</Say>
              <Answer text={answerText(d, state, hasKey, watch)} />
            </View>
          ))}
          <Current step={step} flow={flow} scale={profile.effort_scale} />
          {flow.error && (
            <View style={s.chat}>
              <Text style={s.error} accessibilityRole="alert">
                {flow.error}
              </Text>
              <Button label="Retry" onPress={flow.retry} />
            </View>
          )}
        </View>
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  chat: { gap: 14 },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
});
