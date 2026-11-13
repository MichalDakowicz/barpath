import { EXPERIENCE_OPTIONS, GOAL_OPTIONS, MAX_LIFTS, maxE1rm, POPULAR_EXERCISES, PREF_KINDS, SEX_OPTIONS, type OnboardingStep } from "@barpath/core";
import type { OnboardingState } from "../../lib/onboardingState";

const label = (list: readonly { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? id;

/** One line for the lifter's answer bubble once a step is done. */
export function answerText(step: OnboardingStep, { answers: a, skipped, gym, injuries }: OnboardingState, hasKey: boolean, watch: boolean): string {
  if (skipped.includes(step)) return step === "key" ? "Later" : step === "watch" ? "No watch" : "Skipped";
  switch (step) {
    case "goal":
      return [GOAL_OPTIONS.find((o) => o.value === a.goal)?.label, a.priority?.length && `priority: ${a.priority.map((id) => label(MAX_LIFTS, id)).join(", ")}`].filter(Boolean).join(" · ");
    case "about":
      return (
        [
          EXPERIENCE_OPTIONS.find((o) => o.value === a.experience)?.label,
          a.bodyweight && `${a.bodyweight} kg`,
          a.height && `${a.height} cm`,
          SEX_OPTIONS.find((o) => o.value === a.sex)?.label,
          a.age && `${a.age} years`,
        ]
          .filter(Boolean)
          .join(" · ") || "Prefer not to say"
      );
    case "time":
      return `${a.days} days a week, up to ${a.minutes} min`;
    case "gym":
      return gym?.label ?? "My gym";
    case "maxes":
      return (
        MAX_LIFTS.flatMap((l) => {
          const m = a.maxes?.[l.id];
          if (!m) return [];
          const e = maxE1rm(m);
          return [`${l.label}: ${e === undefined ? "don't know" : `e1RM ${Math.round(e)} kg`}`];
        }).join(" · ") || "Nothing yet"
      );
    case "prefs":
      return (
        [
          ...Object.entries(a.prefs ?? {}).map(([id, p]) => `${PREF_KINDS.find((k) => k.id === p)?.mark} ${label(POPULAR_EXERCISES, id)}`),
          injuries && "injury note saved",
        ]
          .filter(Boolean)
          .join(" · ") || "No preferences"
      );
    case "watch":
      return watch ? "Connected" : "No watch";
    case "key":
      return hasKey ? "Key saved" : "Later";
    case "plan":
      return "";
  }
}
