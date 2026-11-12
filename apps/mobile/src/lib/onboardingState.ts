import "expo-sqlite/localStorage/install";
import { ONBOARDING_STEPS, type OnboardingAnswers, type OnboardingStep } from "@barpath/core";

// Where the lifter is in the first-run flow, kept on the phone so a restart resumes at the same step.

export interface OnboardingState {
  step: OnboardingStep;
  answers: OnboardingAnswers;
  skipped: OnboardingStep[];
  /** What the gym step did, so going back and answering again replaces it instead of duplicating it. */
  gym?: { id: string | null; label: string; /** The gym that was active before this run made one, put back if the lifter answers again. */ prevActive?: string | null };
  /** Set ids of the maxes saved as PR entries, per lift. */
  maxSets: Record<string, string>;
  injuries?: { text: string; id: string };
}

export const freshState = (answers: OnboardingAnswers): OnboardingState => ({ step: ONBOARDING_STEPS[0], answers, skipped: [], maxSets: {} });

const key = (userId: string) => `barpath.onboarding.${userId}`;

export function loadOnboarding(userId: string): OnboardingState | null {
  try {
    const raw = localStorage.getItem(key(userId));
    const s = raw ? (JSON.parse(raw) as OnboardingState) : null;
    return s && ONBOARDING_STEPS.includes(s.step) ? s : null;
  } catch {
    return null;
  }
}

export function saveOnboarding(userId: string, s: OnboardingState) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(s));
  } catch {
    // storage unavailable: the flow still works, it just won't resume
  }
}

export function clearOnboarding(userId: string) {
  try {
    localStorage.removeItem(key(userId));
  } catch {
    // nothing to clear
  }
}
