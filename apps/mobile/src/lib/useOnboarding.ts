import {
  activeGym,
  generatePlan,
  MAX_LIFTS,
  maxPrEntry,
  ONBOARDING_STEPS,
  onboardingGenerateInput,
  onboardingProfilePatch,
  POPULAR_EXERCISES,
  prEntry,
  profileAnswers,
  summarize,
  toPlan,
  type GymTemplate,
  type MaxAnswer,
  type OnboardingAnswers,
  type PrefKind,
  type Profile,
} from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { useEffect, useMemo, useState } from "react";
import { addGym, deleteGym, useGyms } from "./gyms";
import { listLlmKeys } from "./llm";
import { clearOnboarding, freshState, loadOnboarding, saveOnboarding, type OnboardingState } from "./onboardingState";
import { clearPref, setPref, usePrefs } from "./prefs";
import { savePlan, setActivePlan } from "./plans";
import { addSet, removeSet, useSets } from "./sets";
import { supabase } from "./supabase";

export type OnboardingExit = "today" | "coach";

interface Options {
  userId: string;
  profile: Profile;
  update: (patch: Partial<Profile>) => Promise<void>;
  /** Run again from Profile: starts from the profile's answers and never resumes a saved run. */
  rerun: boolean;
  onDone: (to: OnboardingExit) => void;
}

const advance = (s: OnboardingState, skip: boolean): OnboardingState => ({
  ...s,
  step: ONBOARDING_STEPS[Math.min(ONBOARDING_STEPS.indexOf(s.step) + 1, ONBOARDING_STEPS.length - 1)]!,
  skipped: skip ? [...new Set([...s.skipped, s.step])] : s.skipped.filter((x) => x !== s.step),
});

/**
 * The first-run flow's state and what each step saves. Every answer is written at once (profile,
 * gym, sets, preferences) and the position is kept on the phone, so killing the app loses nothing.
 */
export function useOnboarding({ userId, profile, update, rerun, onDone }: Options) {
  const gyms = useGyms();
  const sets = useSets();
  const prefsNow = usePrefs();
  const [state, setState] = useState<OnboardingState>(() => (!rerun && loadOnboarding(userId)) || freshState(rerun ? profileAnswers(profile) : {}));
  const [hasKey, setHasKey] = useState(false);
  const { step, answers } = state;

  useEffect(() => {
    if (!rerun) saveOnboarding(userId, state);
  }, [userId, rerun, state]);

  useEffect(() => {
    if (step === "plan") listLlmKeys().then((k) => setHasKey(k.length > 0), () => undefined);
  }, [step]);

  const generated = useMemo(() => {
    if (step !== "plan") return null;
    const bestE1rms = Object.fromEntries(summarize(sets).map((l) => [l.exerciseId, l.e1rm]));
    return generatePlan(onboardingGenerateInput(answers, { goal: profile.goal, gym: activeGym(gyms), bar: profile.bar_kg, bestE1rms, newId: randomUUID }));
  }, [step, answers, profile.goal, profile.bar_kg, gyms, sets]);

  const skip = () => setState((s) => advance(s, true));
  const next = (skipped = false) => setState((s) => advance(s, skipped));

  /** Goal, about and time: patch the answers and the profile. */
  function answer(patch: Partial<OnboardingAnswers>) {
    const merged = { ...answers, ...patch };
    void update(onboardingProfilePatch(merged));
    setState((s) => advance({ ...s, answers: merged }, false));
  }

  /** A gym from a template, or the one already active. Answering again replaces the gym this run made. */
  function chooseGym(choice: GymTemplate | "keep") {
    if (state.gym?.id) deleteGym(state.gym.id);
    const kept = choice === "keep" ? gyms.find((g) => g.active && g.id !== state.gym?.id) : undefined;
    const made = choice === "keep" ? undefined : addGym(choice);
    const gym = made ? { id: made.id, label: made.name } : { id: null, label: kept?.name ?? "My gym" };
    setState((s) => advance({ ...s, gym }, false));
  }

  /** Known maxes become PR entries; "I don't know" is kept as an answer only. Answering again replaces them. */
  function saveMaxes(maxes: Record<string, MaxAnswer>) {
    const maxSets = { ...state.maxSets };
    for (const lift of MAX_LIFTS) {
      const old = maxSets[lift.id];
      if (old) removeSet(old);
      delete maxSets[lift.id];
      const input = maxPrEntry(lift.id, maxes[lift.id] ?? { kind: "unknown" }, profile.effort_scale, answers.bodyweight);
      const entry = input && prEntry(input);
      if (entry?.ok) maxSets[lift.id] = addSet(entry.set).id;
    }
    setState((s) => advance({ ...s, answers: { ...s.answers, maxes }, maxSets }, false));
  }

  /** Preferences are saved right away; the injuries note goes to the server and can fail. */
  async function savePrefs(prefs: Record<string, PrefKind>, injuries: string): Promise<string | null> {
    const text = injuries.trim();
    let saved = state.injuries;
    if (text !== (saved?.text ?? "")) {
      let id: string | undefined;
      if (text) {
        const r = await supabase.from("coach_note").insert({ note: text }).select("id").single();
        if (r.error) return "Couldn't save that note. Check your connection and try again.";
        id = (r.data as { id: string }).id;
      }
      if (saved) await supabase.from("coach_note").delete().eq("id", saved.id);
      saved = id ? { text, id } : undefined;
    }
    for (const e of POPULAR_EXERCISES) {
      const want = prefs[e.id];
      const have = prefsNow.find((p) => p.id === e.id)?.pref;
      if (want && want !== have) setPref(e.id, want);
      else if (!want && have) clearPref(e.id);
    }
    setState((s) => advance({ ...s, answers: { ...s.answers, prefs }, injuries: saved }, false));
    return null;
  }

  function complete(to: OnboardingExit) {
    void update({ onboarded_at: new Date().toISOString() });
    clearOnboarding(userId);
    onDone(to);
  }

  /** Save the generated plan as the active one and leave. */
  function acceptPlan(to: OnboardingExit) {
    if (generated && !("error" in generated)) {
      const plan = toPlan(generated, randomUUID(), new Date().toISOString());
      savePlan(plan);
      setActivePlan(plan.id);
    }
    complete(to);
  }

  /** One step back; false when already on the first. */
  function back(): boolean {
    const i = ONBOARDING_STEPS.indexOf(step);
    if (i === 0) return false;
    setState((s) => ({ ...s, step: ONBOARDING_STEPS[i - 1]! }));
    return true;
  }

  const existingGym = gyms.find((g) => g.active && g.id !== state.gym?.id) ?? null;

  return { state, hasKey, setHasKey, generated, existingGym, answer, chooseGym, saveMaxes, savePrefs, skip, next, back, acceptPlan, skipSetup: () => complete("today") };
}

export type OnboardingFlow = ReturnType<typeof useOnboarding>;
