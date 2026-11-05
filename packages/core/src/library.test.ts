import { afterEach, describe, expect, it } from "vitest";
import { exerciseById, exerciseFromRow, liftsIn, searchExercises, setLibrary, type ExerciseRow } from "./index";

const row = (id: string, name: string, extra: Partial<ExerciseRow> = {}): ExerciseRow => ({
  id,
  name,
  short_name: name.toLowerCase(),
  accent: "orange",
  equipment: "dumbbell",
  primary_muscles: ["chest"],
  movement_pattern: "horizontal_push",
  is_compound: true,
  ...extra,
});

afterEach(() => setLibrary([]));

describe("exercise library", () => {
  it("maps rows and resolves library ids next to the starters", () => {
    setLibrary([exerciseFromRow(row("dumbbell_bench_press", "Dumbbell Bench Press")), exerciseFromRow(row("front_squat", "Front Squat", { equipment: "barbell", is_compound: true }))]);
    expect(exerciseById("dumbbell_bench_press")?.name).toBe("Dumbbell Bench Press");
    expect(exerciseById("front_squat")?.barbell).toBe(true);
    expect(exerciseById("squat")?.name).toBe("Back squat");
  });

  it("never lets a library row replace a starter", () => {
    setLibrary([exerciseFromRow(row("squat", "Barbell Squat"))]);
    expect(exerciseById("squat")?.name).toBe("Back squat");
  });

  it("searches by every word, starters and prefix matches first", () => {
    setLibrary([exerciseFromRow(row("dumbbell_bench_press", "Dumbbell Bench Press")), exerciseFromRow(row("incline_bench", "Incline Bench Press"))]);
    expect(searchExercises("bench").map((e) => e.id)).toEqual(["bench", "incline_bench", "dumbbell_bench_press"]);
    expect(searchExercises("dumb bench").map((e) => e.id)).toEqual(["dumbbell_bench_press"]);
    expect(searchExercises("  ")).toEqual([]);
  });

  it("lists the lifts that have sets, starters first", () => {
    setLibrary([exerciseFromRow(row("front_squat", "Front Squat"))]);
    const sets = [{ exerciseId: "front_squat", weight: 100, reps: 3, at: "a" }, { exerciseId: "bench", weight: 80, reps: 5, at: "b" }];
    expect(liftsIn(sets).map((e) => e.id)).toEqual(["bench", "front_squat"]);
  });
});
