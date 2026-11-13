import type { OnboardingStep } from "@barpath/core";

/** What the coach says at each step. */
export const COACH_SAYS: Record<OnboardingStep, string> = {
  goal: "Hey, I'm your Barpath coach. A few quick questions and I'll build your first plan. What are you training for?",
  about: "Tell me a bit about you so I pick sensible starting loads. All of it is optional.",
  time: "How many days a week can you train, and how long do you have per session?",
  gym: "Where do you train? Pick the closest match. Plates and other details can wait in Profile → Gyms.",
  maxes: "What are your current maxes? A 1RM works, or a recent heavy set of a few reps. Not sure? Say so and week one calibrates that lift.",
  prefs: "Any exercises you love or want to skip? Tap to cycle: like, dislike, avoid.",
  watch: "Wear a watch? I can read your sleep, HRV and resting heart rate from Health Connect to tell how recovered you are.",
  key: "Last piece: the coach chat. It runs on your own AI key, and a free Gemini key works.",
  plan: "That's all I need. Here's your first plan.",
};
