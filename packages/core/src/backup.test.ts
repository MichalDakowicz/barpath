import { describe, expect, it } from "vitest";
import { buildBackup, importableProfile, newById, parseBackup, setsToCsv, type StoredSet } from "./index";

const set = (id: string, extra: Partial<StoredSet> = {}): StoredSet => ({ id, exerciseId: "squat", weight: 100, reps: 5, at: "2026-11-05T10:30:00.000Z", ...extra });

describe("backup", () => {
  it("round-trips a full export", () => {
    const b = buildBackup({ profile: { goal: "strength" }, sets: [set("a")], plans: [], workouts: [], gyms: [], prefs: [{ id: "bench", pref: "avoid", updatedAt: "x" }], notes: [], feedback: [], landmarks: [], metrics: [], checkins: [], coachNotes: [] }, new Date("2026-11-05T12:00:00Z"));
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok && r.parts.sets).toEqual([set("a")]);
    expect(r.ok && r.parts.prefs[0]?.pref).toBe("avoid");
    expect(b.exportedAt).toBe("2026-11-05T12:00:00.000Z");
  });

  it("still reads version 1 files and skips bad sets", () => {
    const r = parseBackup(JSON.stringify({ version: 1, sets: [set("a"), { id: "b", exerciseId: "squat", weight: "heavy", reps: 5, at: "x" }] }));
    expect(r.ok && [r.parts.sets.length, r.skipped, r.parts.plans]).toEqual([1, 1, []]);
  });

  it("reads plans from before blocks existed", () => {
    const plan = { id: "p", name: "Old", trainingDays: [1], active: true, sessions: [], updatedAt: "x" };
    const r = parseBackup(JSON.stringify({ version: 2, plans: [plan] }));
    expect(r.ok && r.parts.plans).toEqual([plan]);
  });

  it("checks blocks and the cycle start of imported plans", () => {
    const base = { id: "p", name: "P", trainingDays: [1], active: true, sessions: [], updatedAt: "x" };
    const blocks = [{ id: "a", kind: "deload", weeks: 2 }];
    const read = (extra: object) => {
      const r = parseBackup(JSON.stringify({ version: 2, plans: [{ ...base, ...extra }] }));
      return r.ok ? r.parts.plans[0] : null;
    };
    expect(read({ blocks, cycleStart: "2026-11-02T00:00:00Z" })).toEqual({ ...base, blocks, cycleStart: "2026-11-02T00:00:00Z" });
    expect(read({ blocks, cycleStart: "nope" })).toEqual({ ...base, blocks });
    expect(read({ blocks: [{ id: "a", kind: "bogus", weeks: 2 }], cycleStart: "2026-11-02T00:00:00Z" })).toEqual(base);
  });

  it("reads files from before feedback existed, and keeps only valid feedback and landmarks", () => {
    const old = parseBackup(JSON.stringify({ version: 2, sets: [] }));
    expect(old.ok && [old.parts.feedback, old.parts.landmarks]).toEqual([[], []]);
    const good = { id: "f1", workoutId: "w", muscle: "chest", pump: 2, createdAt: "t", updatedAt: "t" };
    const feedback = [good, { ...good, id: "f2", muscle: "overall", performance: 1 }, { ...good, id: "f3", muscle: "toes" }, { ...good, id: "f4", pump: 5 }, { ...good, id: "" }];
    const landmarks = [{ muscle: "chest", mev: 8, mrv: 20 }, { muscle: "back", mev: 8 }, { muscle: "toes", mev: 1 }, { muscle: "abs", mev: 99 }, { muscle: "calves", mev: 12, mrv: 8 }];
    const r = parseBackup(JSON.stringify({ version: 2, feedback, landmarks }));
    expect(r.ok && r.parts.feedback.map((f) => f.id)).toEqual(["f1", "f2"]);
    expect(r.ok && r.parts.landmarks.map((l) => l.muscle)).toEqual(["chest", "back"]);
  });

  it("reads files from before health metrics, and keeps only valid metrics", () => {
    const old = parseBackup(JSON.stringify({ version: 2, sets: [] }));
    expect(old.ok && old.parts.metrics).toEqual([]);
    const m = { day: "2026-11-12", kind: "rhr", value: 52, source: "com.mi.health", device: "Xiaomi Redmi Watch 5" };
    const metrics = [m, { ...m, kind: "stress" }, { ...m, day: "12/11/2026" }, { ...m, value: "52" }, { ...m, source: "" }, { ...m, kind: "rhr_sleep", extra: 1 }];
    const r = parseBackup(JSON.stringify({ version: 2, metrics }));
    expect(r.ok && r.parts.metrics).toEqual([m, { ...m, kind: "rhr_sleep" }]);
  });

  it("reads files from before check-ins, and keeps only valid check-ins", () => {
    const old = parseBackup(JSON.stringify({ version: 2, sets: [] }));
    expect(old.ok && old.parts.checkins).toEqual([]);
    const c = { id: "c1", day: "2026-11-13", stress: 2, soreness: { chest: 3 }, updatedAt: "t" };
    const checkins = [c, { ...c, id: "c2", stress: 9, soreness: {} }, { ...c, id: "c3", day: "nope" }, { ...c, id: "c4", day: "2026-11-14", extra: 1 }];
    const r = parseBackup(JSON.stringify({ version: 2, checkins }));
    expect(r.ok && r.parts.checkins).toEqual([c, { ...c, id: "c4", day: "2026-11-14" }]);
    const dup = parseBackup(JSON.stringify({ version: 2, checkins: [c, { ...c, id: "c5", stress: 4, updatedAt: "u" }, { ...c, day: "2026-02-31", id: "c6" }] }));
    expect(dup.ok && dup.parts.checkins.map((x) => x.id)).toEqual(["c5"]);
  });

  // Bug: a note without its time lands as new and clears or reopens a stop sign; one bad row fails the whole import.
  it("reads files from before coach notes, and keeps only notes the server takes, with their time", () => {
    const old = parseBackup(JSON.stringify({ version: 2, sets: [] }));
    expect(old.ok && old.parts.coachNotes).toEqual([]);
    const n = { id: "3f0c1a52-7d1e-4c55-9a57-0f6f8a1b2c3d", note: "Cleared (2026-11-20): doctor said yes", created_at: "2026-11-20T10:00:00.123456+00:00" };
    const coachNotes = [{ ...n, user_id: "someone" }, { ...n, id: "x" }, { ...n, note: "" }, { ...n, note: "a".repeat(501) }, { ...n, created_at: "yesterday" }, { ...n, created_at: undefined }];
    const r = parseBackup(JSON.stringify({ version: 2, coachNotes }));
    expect(r.ok && r.parts.coachNotes).toEqual([n]);
  });

  it("rejects files that aren't exports", () => {
    expect(parseBackup("nope")).toEqual({ ok: false, error: "That file isn't JSON." });
    expect(parseBackup('{"sets": []}').ok).toBe(false);
  });

  it("keeps only what isn't here yet", () => {
    expect(newById([set("a")], [set("a"), set("b")]).map((s) => s.id)).toEqual(["b"]);
  });
});

describe("importableProfile", () => {
  it("applies the onboarding fields and ignores bad values and the stamp", () => {
    const r = importableProfile({ goal: "strength", experience: "1to3", bodyweight_kg: 82.5, height_cm: 5, sex: "male", birth_year: 1990, days_per_week: 4, session_minutes: 90, priority_lifts: ["squat"], onboarded_at: "2026-01-01" });
    expect(r).toEqual({ goal: "strength", experience: "1to3", bodyweight_kg: 82.5, sex: "male", birth_year: 1990, days_per_week: 4, session_minutes: 90, priority_lifts: ["squat"] });
  });

  it("rejects fractional integer fields", () => {
    expect(importableProfile({ birth_year: 1990.5, days_per_week: 3.5 })).toEqual({});
  });

  it("reads a file from before onboarding", () => {
    expect(importableProfile({ goal: "hybrid", tone: "buddy", effort_scale: "rir" })).toEqual({ goal: "hybrid", tone: "buddy", effort_scale: "rir" });
    expect(importableProfile({})).toEqual({});
  });
});

describe("setsToCsv", () => {
  it("writes a header and one escaped row per set, oldest first", () => {
    const csv = setsToCsv([
      set("b", { at: "2026-11-06T09:00:00.000Z", videoUrl: 'https://x.y/?a="1",2', target: { weight: 100, reps: 5, rir: 2 } }),
      set("a", { rpe: 8, kind: "warmup" }),
    ]);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("date,time,exercise,exercise_id,weight_kg,reps,rpe,set_type,skipped,target_weight_kg,target_reps,target_rir,bodyweight_kg,video_url");
    expect(lines[1]).toBe("2026-11-05,10:30:00,Back squat,squat,100,5,8,warmup,,,,,,");
    expect(lines[2]).toBe('2026-11-06,09:00:00,Back squat,squat,100,5,,normal,,100,5,2,,"https://x.y/?a=""1"",2"');
  });
});
