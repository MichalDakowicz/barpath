import { answerDraft, draftAnswer, draftState, MAX_LIFTS, type MaxAnswer, type MaxDraft } from "@barpath/core";
import { useState } from "react";
import { View } from "react-native";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { controls, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { MaxRow } from "./MaxRow";
import { Say } from "./Say";

export function MaxesStep({ flow, scale }: { flow: OnboardingFlow; scale: "rpe" | "rir" }) {
  const [drafts, setDrafts] = useState<Record<string, MaxDraft>>(() =>
    Object.fromEntries(MAX_LIFTS.map((l) => [l.id, answerDraft(flow.state.answers.maxes?.[l.id], scale)])),
  );

  const incomplete = MAX_LIFTS.some((l) => draftState(drafts[l.id] ?? {}, scale) === "incomplete");

  function save() {
    const maxes: Record<string, MaxAnswer> = {};
    for (const l of MAX_LIFTS) {
      const a = draftAnswer(drafts[l.id] ?? {}, scale);
      if (a) maxes[l.id] = a;
    }
    flow.saveMaxes(maxes);
  }

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.maxes}</Say>
      {MAX_LIFTS.map((l) => (
        <MaxRow key={l.id} name={l.label} draft={drafts[l.id] ?? {}} scale={scale} onChange={(d) => setDrafts((all) => ({ ...all, [l.id]: d }))} />
      ))}
      <StepButtons label="Continue" disabled={incomplete} onNext={save} onSkip={flow.skip} />
    </View>
  );
}
