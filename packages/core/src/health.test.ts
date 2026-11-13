import { describe, expect, it } from "vitest";
import { BACKFILL_DAYS, describeHealthSource, healthReadWindow, rawReadStart, shouldSyncHealth, syncedAgo, type HealthRecords } from "./health";
import { dailyMetrics, keepHealthRows, mergedSleepSpans } from "./healthDaily";

const watch = { source: "com.mi.health", device: "Xiaomi Redmi Watch 5" };
const phone = { source: "com.google.android.apps.fitness", device: "" };
/** Fixed UTC+2 days, so the tests don't depend on the machine's time zone. */
const day = (d: Date) => new Date(d.getTime() + 2 * 3_600_000).toISOString().slice(0, 10);
const run = (r: HealthRecords) => dailyMetrics(r, day);
const of = (rows: ReturnType<typeof run>, kind: string, source = watch.source) => rows.filter((r) => r.kind === kind && r.source === source);

// Night of 11-11 to 11-12 in UTC+2: asleep 22:30 to 06:30 local = 20:30Z to 04:30Z.
const night = { ...watch, start: "2026-11-11T20:30:00Z", end: "2026-11-12T04:30:00Z" };

describe("sleep", () => {
  it("counts a session on the day it ended, across midnight, without a stage list", () => {
    expect(run({ sleep: [night] })).toEqual([{ day: "2026-11-12", kind: "sleep_min", value: 480, ...watch }]);
  });

  it("leaves out awake and out-of-bed time and reports deep and REM from stages", () => {
    const rows = run({
      sleep: [
        {
          ...night,
          stages: [
            { start: "2026-11-11T20:30:00Z", end: "2026-11-11T21:00:00Z", stage: "awake" },
            { start: "2026-11-11T21:00:00Z", end: "2026-11-11T23:00:00Z", stage: "light" },
            { start: "2026-11-11T23:00:00Z", end: "2026-11-12T00:30:00Z", stage: "deep" },
            { start: "2026-11-12T00:30:00Z", end: "2026-11-12T02:00:00Z", stage: "rem" },
            { start: "2026-11-12T02:00:00Z", end: "2026-11-12T02:20:00Z", stage: "out_of_bed" },
            { start: "2026-11-12T02:20:00Z", end: "2026-11-12T04:30:00Z", stage: "sleeping" },
          ],
        },
      ],
    });
    expect(of(rows, "sleep_min")[0]!.value).toBe(120 + 90 + 90 + 130);
    expect(of(rows, "sleep_deep_min")[0]!.value).toBe(90);
    expect(of(rows, "sleep_rem_min")[0]!.value).toBe(90);
  });

  it("adds a nap to the same day and drops sessions over 16 hours", () => {
    const nap = { ...watch, start: "2026-11-12T11:00:00Z", end: "2026-11-12T11:30:00Z" };
    expect(of(run({ sleep: [night, nap] }), "sleep_min")[0]!.value).toBe(510);
    expect(run({ sleep: [{ ...watch, start: "2026-11-11T00:00:00Z", end: "2026-11-11T17:00:00Z" }] })).toEqual([]);
  });
});

describe("hrv", () => {
  it("averages the day's RMSSD, one decimal, and skips impossible values", () => {
    const hrv = [40, 50, 45.55, 0, 301, -3].map((v, i) => ({ ...watch, time: `2026-11-12T0${i}:00:00Z`, ms: v }));
    expect(of(run({ hrv }), "hrv_rmssd")).toEqual([{ day: "2026-11-12", kind: "hrv_rmssd", value: 45.2, ...watch }]);
  });

  it("prefers readings taken during sleep, even before midnight", () => {
    const hrv = [
      { ...watch, time: "2026-11-11T22:00:00Z", ms: 70 },
      { ...watch, time: "2026-11-12T02:00:00Z", ms: 90 },
      { ...watch, time: "2026-11-12T10:00:00Z", ms: 20 },
    ];
    expect(of(run({ sleep: [night], hrv }), "hrv_rmssd")).toEqual([{ day: "2026-11-12", kind: "hrv_rmssd", value: 80, ...watch }]);
  });

  it("falls back to the whole day when none fall in sleep", () => {
    const hrv = [{ ...watch, time: "2026-11-12T10:00:00Z", ms: 60 }];
    expect(of(run({ sleep: [night], hrv }), "hrv_rmssd")[0]!.value).toBe(60);
  });
});

describe("resting heart rate", () => {
  it("takes the lowest record of the day and ignores impossible ones", () => {
    const rhr = [52, 49, 20, 160].map((bpm, i) => ({ ...watch, time: `2026-11-12T0${i}:00:00Z`, bpm }));
    expect(of(run({ rhr }), "rhr")).toEqual([{ day: "2026-11-12", kind: "rhr", value: 49, ...watch }]);
  });

  // 40 minutes of samples every minute: 8 bins of 5, the quietest averaging 50.
  const sleepHr = (base: number) =>
    Array.from({ length: 40 }, (_, i) => ({ ...watch, time: new Date(Date.parse("2026-11-12T01:00:00Z") + i * 60_000).toISOString(), bpm: i < 5 ? base : base + 8 }));

  it("derives rhr_sleep from sleep heart rate, whether or not a record exists", () => {
    expect(of(run({ sleep: [night], heartRate: sleepHr(50) }), "rhr_sleep")).toEqual([{ day: "2026-11-12", kind: "rhr_sleep", value: 50, ...watch }]);
    const rows = run({ sleep: [night], heartRate: sleepHr(50), rhr: [{ ...watch, time: "2026-11-12T05:00:00Z", bpm: 55 }] });
    expect(of(rows, "rhr").map((r) => r.value)).toEqual([55]);
    expect(of(rows, "rhr_sleep").map((r) => r.value)).toEqual([50]);
  });

  it("never derives from daytime samples or from too few of them, and counts a repeated sample once", () => {
    const daytime = sleepHr(50).map((s, i) => ({ ...s, time: new Date(Date.parse("2026-11-12T08:00:00Z") + i * 60_000).toISOString() }));
    expect(of(run({ sleep: [night], heartRate: daytime }), "rhr_sleep")).toEqual([]);
    expect(of(run({ sleep: [night], heartRate: sleepHr(50).slice(0, 20) }), "rhr_sleep")).toEqual([]);
    expect(of(run({ heartRate: sleepHr(50) }), "rhr_sleep")).toEqual([]);
    expect(of(run({ sleep: [night], heartRate: sleepHr(50).slice(0, 20).flatMap((x) => [x, x]) }), "rhr_sleep")).toEqual([]);
  });
});

describe("totals", () => {
  it("sums steps and exercise minutes per day, split at local midnight", () => {
    const rows = run({
      steps: [
        { ...watch, start: "2026-11-11T21:30:00Z", end: "2026-11-11T21:59:00Z", count: 100 },
        { ...watch, start: "2026-11-11T22:00:00Z", end: "2026-11-11T22:30:00Z", count: 300 },
        { ...watch, start: "2026-11-12T09:00:00Z", end: "2026-11-12T09:30:00Z", count: 4000.4 },
      ],
      exercise: [
        { ...watch, start: "2026-11-12T16:00:00Z", end: "2026-11-12T16:45:00Z" },
        { ...watch, start: "2026-11-12T17:00:00Z", end: "2026-11-12T17:20:00Z" },
      ],
    });
    expect(of(rows, "steps").map((r) => [r.day, r.value])).toEqual([
      ["2026-11-11", 100],
      ["2026-11-12", 4300],
    ]);
    expect(of(rows, "exercise_min")).toEqual([{ day: "2026-11-12", kind: "exercise_min", value: 65, ...watch }]);
  });
});

describe("sources", () => {
  it("keeps each source and device apart, never merging", () => {
    const rows = run({
      steps: [
        { ...watch, start: "2026-11-12T09:00:00Z", end: "2026-11-12T09:30:00Z", count: 4000 },
        { ...phone, start: "2026-11-12T09:00:00Z", end: "2026-11-12T09:30:00Z", count: 4200 },
      ],
      hrv: [{ ...watch, time: "2026-11-12T10:00:00Z", ms: 60 }],
    });
    expect(rows).toHaveLength(3);
    expect(of(rows, "steps", phone.source)[0]).toMatchObject({ value: 4200, device: "" });
    expect(of(rows, "steps")[0]).toMatchObject({ value: 4000, device: watch.device });
  });

  it("works with any subset, including none", () => {
    expect(run({})).toEqual([]);
    expect(run({ hrv: [], sleep: [], steps: [] })).toEqual([]);
    expect(run({ sleep: [night] })).toHaveLength(1);
  });
});

describe("shouldSyncHealth", () => {
  const now = new Date("2026-11-12T12:00:00Z");
  it("reads on open at most once an hour", () => {
    expect(shouldSyncHealth(null, now, "open")).toBe(true);
    expect(shouldSyncHealth("garbage", now, "open")).toBe(true);
    expect(shouldSyncHealth("2026-11-12T11:30:00Z", now, "open")).toBe(false);
    expect(shouldSyncHealth("2026-11-12T11:00:00Z", now, "open")).toBe(true);
    expect(shouldSyncHealth("2026-11-12T13:00:00Z", now, "open")).toBe(true);
  });

  it("always reads in the background and on manual sync", () => {
    expect(shouldSyncHealth("2026-11-12T11:59:00Z", now, "background")).toBe(true);
    expect(shouldSyncHealth("2026-11-12T11:59:00Z", now, "manual")).toBe(true);
  });
});

describe("healthReadWindow", () => {
  const now = new Date(2026, 10, 12, 14, 30);
  const at = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()];

  it("backfills 30 days from local midnight on the first sync", () => {
    const { from, to } = healthReadWindow(null, now);
    expect(at(from)).toEqual([2026, 10, 13, 0]);
    expect(to).toBe(now);
    expect(BACKFILL_DAYS).toBe(30);
  });

  it("starts a week before the last sync, capped at 30 days", () => {
    expect(at(healthReadWindow(new Date(2026, 10, 12, 8).toISOString(), now).from)).toEqual([2026, 11, 5, 0]);
    expect(at(healthReadWindow(new Date(2026, 8, 1).toISOString(), now).from)).toEqual([2026, 10, 13, 0]);
    expect(at(healthReadWindow(new Date(2027, 0, 1).toISOString(), now).from)).toEqual([2026, 10, 13, 0]);
  });
});

describe("describeHealthSource", () => {
  it("names known apps, falls back to the package and adds the device", () => {
    expect(describeHealthSource(watch)).toBe("Mi Fitness · Xiaomi Redmi Watch 5");
    expect(describeHealthSource(phone)).toBe("Google Fit");
    expect(describeHealthSource({ source: "com.android.healthconnect.phone", device: "Nothing A059P" })).toBe("This phone · Nothing A059P");
    expect(describeHealthSource({ source: "com.android.healthconnect.phone.steps", device: "" })).toBe("This phone");
    expect(describeHealthSource({ source: "org.example.app", device: "" })).toBe("org.example.app");
  });
});

describe("syncedAgo", () => {
  const now = new Date("2026-11-12T12:00:00Z");
  it("reads like a person", () => {
    expect(syncedAgo("2026-11-12T11:59:40Z", now)).toBe("just now");
    expect(syncedAgo("2026-11-12T11:48:00Z", now)).toBe("12 min ago");
    expect(syncedAgo("2026-11-12T09:00:00Z", now)).toBe("3 h ago");
    expect(syncedAgo("2026-11-11T09:00:00Z", now)).toBe("yesterday");
    expect(syncedAgo("2026-11-08T09:00:00Z", now)).toBe("4 days ago");
  });
});

describe("overlapping and zoned records", () => {
  it("counts overlapping sleep sessions of one source once", () => {
    const other = { ...watch, start: "2026-11-12T02:00:00Z", end: "2026-11-12T05:00:00Z" };
    expect(of(run({ sleep: [night, other] }), "sleep_min")[0]!.value).toBe(510);
    expect(mergedSleepSpans([night, other])).toEqual([{ start: "2026-11-11T20:30:00.000Z", end: "2026-11-12T05:00:00.000Z" }]);
  });

  it("uses a record's own zone offset for its day", () => {
    const rows = run({ steps: [{ ...watch, start: "2026-11-12T22:30:00Z", end: "2026-11-12T22:40:00Z", count: 50, startOffset: 120 }, { ...watch, start: "2026-11-12T22:30:00Z", end: "2026-11-12T22:40:00Z", count: 70, startOffset: 0 }] });
    expect(of(rows, "steps").map((r) => [r.day, r.value])).toEqual([["2026-11-13", 50], ["2026-11-12", 70]]);
  });
});

describe("boundary day", () => {
  // Reading from the day before `from` and keeping days from `from` on: the first day is whole.
  const from = new Date(2026, 10, 12);
  const dev = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const at = (h: number, m = 0, d = 11) => new Date(2026, 10, d, h, m).toISOString();
  const rows = dailyMetrics({
    sleep: [{ ...watch, start: at(23), end: at(7, 0, 12) }],
    hrv: [{ ...watch, time: at(23, 30), ms: 80 }, { ...watch, time: at(3, 0, 12), ms: 60 }],
    steps: [{ ...watch, start: at(23, 50), end: at(0, 10, 12), count: 40 }, { ...watch, start: at(9, 0, 12), end: at(9, 30, 12), count: 1000 }],
  });

  it("starts raw reads a day early", () => {
    expect(dev(rawReadStart(from))).toBe("2026-11-11");
  });

  it("keeps the wake-up day's sleep and HRV and drops the earlier day's partial totals", () => {
    const kept = keepHealthRows(rows, { sleep: from, hrv: from, steps: from }, dev);
    expect(kept.filter((r) => r.kind === "sleep_min").map((r) => [r.day, r.value])).toEqual([["2026-11-12", 480]]);
    expect(kept.filter((r) => r.kind === "hrv_rmssd").map((r) => [r.day, r.value])).toEqual([["2026-11-12", 70]]);
    expect(kept.filter((r) => r.kind === "steps").map((r) => [r.day, r.value])).toEqual([["2026-11-12", 1000]]);
    expect(rows.find((r) => r.kind === "steps" && r.day === "2026-11-11")?.value).toBe(40);
  });

  it("writes nothing for a type that was not read", () => {
    expect(keepHealthRows(rows, { sleep: from }, dev).map((r) => r.kind)).toEqual(["sleep_min"]);
  });
});
