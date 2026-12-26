import { expect, it } from "vitest";
import { exerciseById } from "../exercises";
import type { PlanSession } from "../plan";
import { platesFor } from "../plates";
import { matchBlocks, type Known, type Read } from "./matchBlocks";
import { REAL_TURNS, type RealTurn } from "./matchBlocks.turns";

const lift = (exerciseId: string, n: number, reps: number, weight?: number) => ({ exerciseId, sets: Array.from({ length: n }, () => ({ reps, weight, rir: 3 })) });
const upper = [lift("row", 4, 8), lift("ohp", 2, 8), lift("pulldown", 3, 10), lift("pushdown", 3, 12), lift("raise", 2, 12)];
const lower = [lift("legcurl", 3, 10), lift("calf", 3, 12)];
/** The plan of the first check, and the one of the two after it. */
const FIRST: PlanSession[] = [
  { id: "u1", name: "Upper 1 - Heavy bench", exercises: [lift("bench", 4, 4, 85), ...upper] },
  { id: "l1", name: "Lower 1 - Squat", exercises: [lift("squat", 3, 5, 107.5), ...lower] },
  { id: "u2", name: "Upper 2 - Volume bench", exercises: [lift("bench", 4, 8, 75), lift("pullup", 3, 8), lift("row", 3, 10)] },
  { id: "l2", name: "Lower 2 - Deadlift", exercises: [lift("deadlift", 3, 4, 140), ...lower] },
];
const LATER: PlanSession[] = [
  { id: "u1", name: "Upper 1: Heavy bench", exercises: [lift("bench", 4, 4, 85), ...upper] },
  { id: "l1", name: "Lower 1: Deadlift", exercises: [lift("deadlift", 3, 4, 152.5), lift("squat", 3, 6, 102.5), ...lower] },
  { id: "u2", name: "Upper 2: Volume bench", exercises: [lift("bench", 4, 8, 75), lift("row", 3, 10), lift("pulldown", 3, 10)] },
  { id: "l2", name: "Lower 2: Squat", exercises: [lift("squat", 3, 4, 110), lift("rdl", 3, 8), lift("press", 3, 10), ...lower] },
];
const others = { pulldown: "Lat Pulldown", pushdown: "Triceps Pushdown", raise: "Side Lateral Raise", legcurl: "Leg Curl", calf: "Calf Raise", rdl: "Romanian Deadlift", press: "Leg Press" };
const lifts: Known["lifts"] = [
  ...["squat", "bench", "deadlift", "ohp", "row", "pullup"].map((id) => exerciseById(id)!),
  ...Object.entries(others).map(([id, name]) => ({ id, name, short: name, barbell: id === "rdl" })),
];

const PRS = { bench: 105, squat: 144, deadlift: 178.5, row: 85.2, ohp: 67 };
/** What a tool gave, from its short form. A read of records or the log is of the lift the question names. */
function read(tool: string, said: string): Read {
  const [name = "", of = ""] = tool.split(" ");
  const one = /squat/i.test(said) ? "squat" : /bench/i.test(said) ? "bench" : undefined;
  const args = one ? { exercise_id: one } : {};
  const ids = one ? [one] : Object.keys(PRS);
  if (name === "get_prs") return { name, args, out: ids.map((id) => ({ exercise_id: id, best_e1rm: PRS[id as keyof typeof PRS] })) };
  if (name === "get_history") return { name, args, out: ids.map((id) => ({ exercise_id: id })) };
  if (name === "plate_math") return { name, args: { weight: Number(of) }, out: {} };
  if (name === "calc_load") return { name, args: { e1rm: 144, reps: Number(of.split(/[x@]/)[1]), rir: Number(of.split("@")[1]) }, out: { weight: parseFloat(of) } };
  const back = of === "14" ? 21 : 9;
  if (name === "weekly_volume") return { name, args: {}, out: { days: Number(of), groups: [{ group: "chest", sets: 10, plan_a_week: 10 }, { group: "back", sets: back, plan_a_week: "14 a week, starting 2026-12-28" }] } };
  if (name === "get_feedback") return { name, args: {}, out: { weekly_sets: [{ muscle: "chest", sets_last_7_days: 10 }, { muscle: "back", sets_last_7_days: 9 }] } };
  return { name, args: {}, out: {} };
}

const parts = (text: string) => text.split(", ").filter(Boolean);
/** The pictures under an answer: those the model drew, then those code adds. */
function pictures([id, said, reply, , drawn]: RealTurn, tools: string[]): string[] {
  const sessions = id.startsWith("9 ") ? FIRST : LATER;
  const known: Known = { lifts, sessions, next: "u1", perSide: (w) => platesFor(w)?.perSide ?? [] };
  const own = parts(drawn);
  const added = matchBlocks(said, reply, tools.map((t) => read(t, said)), known, own.map((d) => d.split(" ")[0]!));
  return [...own, ...added.map((b) => [b.component, b.exercise_id ?? b.session_id, b.weight].filter((x) => x !== undefined).join(" "))];
}

// Bug: "What is my next session?" gets a loaded bar, because the plan's weight stands in the answer too.
it.each(REAL_TURNS)("%s: %s", (...turn) => {
  const tools = parts(turn[3]);
  expect(pictures(turn, tools)).toEqual(parts(turn[5]));
  // Bug: a tool more, called on the side, turns the picture into another one.
  const more = ["get_plan", "get_prs", "get_history", "weekly_volume 7"].filter((t) => !tools.some((x) => x.startsWith(t.split(" ")[0]!)));
  expect(pictures(turn, [...tools, ...more]), "with everything read").toEqual(parts(turn[5]));
});
