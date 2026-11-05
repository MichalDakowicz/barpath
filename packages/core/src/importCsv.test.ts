import { afterEach, describe, expect, it } from "vitest";
import { exerciseFromRow, matchName, matchNames, parseCsv, parseWhen, readExport, setLibrary } from "./index";

afterEach(() => setLibrary([]));

const STRONG = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2023-05-01 18:30:00,"Leg day, heavy",1h 5m,Squat (Barbell),W,60,5,0,0,,,
2023-05-01 18:30:00,"Leg day, heavy",1h 5m,Squat (Barbell),1,140,5,0,0,,,8.5
2023-05-01 18:30:00,"Leg day, heavy",1h 5m,Running,1,0,0,3.2,1200,,,
2023-05-01 18:30:00,"Leg day, heavy",1h 5m,Lying Leg Curl (Machine),1,40,12,0,0,,,
`;

const HEVY = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"
"Push","1 May 2023, 18:30","1 May 2023, 19:30","","Bench Press (Barbell)","","","0","normal","225","5","","","9"
"Push","1 May 2023, 18:30","1 May 2023, 19:30","","Bench Press (Barbell)","","","1","dropset","185","8","","",""
`;

describe("CSV import", () => {
  it("parses quoted cells and semicolons", () => {
    expect(parseCsv('a;"b;c";"say ""hi"""\n1;2;3')).toEqual([["a", "b;c", 'say "hi"'], ["1", "2", "3"]]);
  });

  it("reads Strong and Hevy dates as local time", () => {
    expect(parseWhen("2023-05-01 18:30:00")).toEqual(new Date(2023, 4, 1, 18, 30));
    expect(parseWhen("1 May 2023, 18:30")).toEqual(new Date(2023, 4, 1, 18, 30));
  });

  it("reads a Strong export, skipping cardio and keeping set types, in pounds when asked", () => {
    const r = readExport(STRONG, "kg");
    expect(r.ok && r.source).toBe("strong");
    expect(r.ok && r.skipped).toBe(1);
    expect(r.ok && r.sets.map((s) => [s.name, s.weight, s.reps, s.kind, s.rpe, s.workoutName])).toEqual([
      ["Squat (Barbell)", 60, 5, "warmup", undefined, "Leg day, heavy"],
      ["Squat (Barbell)", 140, 5, undefined, 8.5, "Leg day, heavy"],
      ["Lying Leg Curl (Machine)", 40, 12, undefined, undefined, "Leg day, heavy"],
    ]);
    const lb = readExport(STRONG, "lb");
    expect(lb.ok && lb.sets[1]!.weight).toBe(63.5);
  });

  it("reads a Hevy export in pounds and keeps the sets of a session in order", () => {
    const r = readExport(HEVY);
    expect(r.ok && r.source).toBe("hevy");
    expect(r.ok && r.sets.map((s) => [s.weight, s.reps, s.kind, s.rpe])).toEqual([
      [102.06, 5, undefined, 9],
      [83.91, 8, "drop", undefined],
    ]);
    expect(r.ok && r.sets[0]!.session).toBe(r.ok && r.sets[1]!.session);
    expect(r.ok && r.sets[1]!.at > r.sets[0]!.at).toBe(true);
  });

  it("rejects other files", () => {
    expect(readExport("a,b\n1,2").ok).toBe(false);
  });
});

describe("matching their names to ours", () => {
  it("is sure about the starters and exact names, guesses the rest", () => {
    setLibrary([exerciseFromRow({ id: "lying_leg_curls", name: "Lying Leg Curls", short_name: "leg curls", accent: "orange", equipment: "machine", primary_muscles: [], movement_pattern: "isolation", is_compound: false })]);
    expect(matchName("Squat (Barbell)")).toMatchObject({ match: { id: "squat" }, sure: true });
    expect(matchName("lying leg curls")).toMatchObject({ match: { id: "lying_leg_curls" }, sure: true });
    expect(matchName("Lying Leg Curl (Machine)")).toMatchObject({ match: { id: "lying_leg_curls" }, sure: false });
    expect(matchName("Zercher Carry").match).toBeNull();
  });

  it("lists each name once, most used first", () => {
    const r = readExport(STRONG);
    expect(r.ok && matchNames(r.sets).map((m) => [m.name, m.count])).toEqual([
      ["Squat (Barbell)", 2],
      ["Lying Leg Curl (Machine)", 1],
    ]);
  });
});
