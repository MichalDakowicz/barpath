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
import { useEffect, useMemo, useRef, useState } from "react";
import { addGym, deleteGym, setActiveGym, useGyms } from "./gyms";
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
  update: (patch: Partial<Profile>) => Promise<boolean>;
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
  const [error, setError] = useState<string | null>(null);
  const last = useRef<() => Promise<boolean>>(undefined);
  const planSaved = useRef(false);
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
    return generatePlan(onboardingGenerateInput(answers, { goal: profile.goal, birthYear: profile.birth_year, gym: activeGym(gyms), bar: profile.bar_kg, bestE1rms, newId: randomUUID }));
  }, [step, answers, profile.goal, profile.birth_year, profile.bar_kg, gyms, sets]);

  const skip = () => setState((s) => advance(s, true));
  const next = (skipped = false) => setState((s) => advance(s, skipped));

  /** Runs a save that has to reach the server; on failure the flow stays put with an error and Retry. */
  async function run(action: () => Promise<boolean>) {
    last.current = action;
    setError(null);
    if (!(await action())) setError("Couldn't save that. Check your connection and try again.");
  }

  /** Goal, about and time: patch the answers and the profile, then move on once the server has them. */
  function answer(patch: Partial<OnboardingAnswers>) {
    const merged = { ...answers, ...patch };
    return run(async () => {
      if (!(await update(onboardingProfilePatch(merged)))) return false;
      setState((s) => advance({ ...s, answers: merged }, false));
      return true;
    });
  }

  /**
   * A gym from a template (which becomes the active one), or the one already active. Answering again
   * removes the gym this run made and brings back the one that was active before.
   */
  function chooseGym(choice: GymTemplate | "keep") {
    const before = state.gym;
    if (before?.id) deleteGym(before.id);
    const prev = before ? (before.prevActive ?? null) : (gyms.find((g) => g.active)?.id ?? null);
    if (prev && before?.id) setActiveGym(prev);
    const kept = choice === "keep" ? gyms.find((g) => g.id === prev) : undefined;
    const made = choice === "keep" ? undefined : addGym(choice);
    if (made && prev) setActiveGym(made.id);
    const gym = made ? { id: made.id, label: made.name, prevActive: prev } : { id: null, label: kept?.name ?? "My gym", prevActive: prev };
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

  /** Stamps setup as done, then leaves; the resume state stays until the stamp is saved. */
  function complete(to: OnboardingExit) {
    return run(async () => {
      if (!(await update({ onboarded_at: new Date().toISOString() }))) return false;
      clearOnboarding(userId);
      onDone(to);
      return true;
    });
  }

  /** Save the generated plan as the active one and leave. */
  function acceptPlan(to: OnboardingExit) {
    if (generated && !("error" in generated) && !planSaved.current) {
      const plan = toPlan(generated, randomUUID(), new Date().toISOString());
      savePlan(plan);
      setActivePlan(plan.id);
      planSaved.current = true;
    }
    return complete(to);
  }

  /** One step back; false when already on the first. */
  function back(): boolean {
    const i = ONBOARDING_STEPS.indexOf(step);
    if (i === 0) return false;
    setState((s) => ({ ...s, step: ONBOARDING_STEPS[i - 1]! }));
    return true;
  }

  const existingGym = (state.gym?.prevActive ? gyms.find((g) => g.id === state.gym?.prevActive) : gyms.find((g) => g.active && g.id !== state.gym?.id)) ?? null;

  return { state, hasKey, setHasKey, generated, existingGym, error, retry: () => last.current && void run(last.current), answer, chooseGym, saveMaxes, savePrefs, skip, next, back, acceptPlan, skipSetup: () => complete("today") };
}

export type OnboardingFlow = ReturnType<typeof useOnboarding>;
