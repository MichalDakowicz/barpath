import type { HealthOrigin, HealthRecords, SleepSession, SleepStageName } from "@barpath/core";
import { readRecords, SleepStageType, type Metadata, type RecordResult, type RecordType } from "react-native-health-connect";

/** The record types the app asks to read, nothing else and never write. */
export const READ_TYPES = ["HeartRateVariabilityRmssd", "SleepSession", "RestingHeartRate", "HeartRate", "Steps", "ExerciseSession"] as const satisfies readonly RecordType[];
export type ReadType = (typeof READ_TYPES)[number];

const PAGE_SIZE = 1000;
const MAX_PAGES = 100;

const STAGES: Readonly<Record<number, SleepStageName>> = {
  [SleepStageType.AWAKE]: "awake",
  [SleepStageType.SLEEPING]: "sleeping",
  [SleepStageType.OUT_OF_BED]: "out_of_bed",
  [SleepStageType.LIGHT]: "light",
  [SleepStageType.DEEP]: "deep",
  [SleepStageType.REM]: "rem",
};

function originOf(meta: Metadata | undefined): HealthOrigin {
  const d = meta?.device;
  return { source: meta?.dataOrigin || "unknown", device: [d?.manufacturer, d?.model].filter(Boolean).join(" ") };
}

async function readAll<T extends ReadType>(type: T, from: Date, to: Date): Promise<RecordResult<T>[]> {
  const out: RecordResult<T>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const timeRangeFilter = { operator: "between", startTime: from.toISOString(), endTime: to.toISOString() } as const;
    const r = await readRecords(type, { timeRangeFilter, pageSize: PAGE_SIZE, pageToken });
    out.push(...r.records);
    if (!r.pageToken || !r.records.length) break;
    pageToken = r.pageToken;
  }
  return out;
}

export interface HealthRead {
  records: HealthRecords;
  sources: HealthOrigin[];
  /** How many of the granted types could be read; 0 means Health Connect itself failed. */
  readable: number;
}

/**
 * Reads the granted types between two moments. A type that fails is left out, so any subset works.
 * Heart rate is read only inside sleep sessions: that is all the resting-rate fallback uses.
 */
export async function readHealth(granted: ReadonlySet<ReadType>, from: Date, to: Date): Promise<HealthRead> {
  const records: HealthRecords = {};
  let readable = 0;
  const attempt = async (type: ReadType, use: () => Promise<void>) => {
    if (!granted.has(type)) return;
    try {
      await use();
      readable++;
    } catch {
      // not readable right now: this type is skipped
    }
  };

  await attempt("HeartRateVariabilityRmssd", async () => {
    records.hrv = (await readAll("HeartRateVariabilityRmssd", from, to)).map((r) => ({ ...originOf(r.metadata), time: r.time, ms: r.heartRateVariabilityMillis }));
  });
  await attempt("RestingHeartRate", async () => {
    records.rhr = (await readAll("RestingHeartRate", from, to)).map((r) => ({ ...originOf(r.metadata), time: r.time, bpm: r.beatsPerMinute }));
  });
  await attempt("SleepSession", async () => {
    records.sleep = (await readAll("SleepSession", from, to)).map(
      (r): SleepSession => ({
        ...originOf(r.metadata),
        start: r.startTime,
        end: r.endTime,
        ...(r.stages?.length ? { stages: r.stages.map((s) => ({ start: s.startTime, end: s.endTime, stage: STAGES[s.stage] ?? "unknown" })) } : {}),
      }),
    );
  });
  await attempt("HeartRate", async () => {
    const samples: NonNullable<HealthRecords["heartRate"]> = [];
    for (const s of records.sleep ?? []) {
      for (const r of await readAll("HeartRate", new Date(s.start), new Date(s.end))) {
        samples.push(...r.samples.map((x) => ({ ...originOf(r.metadata), time: x.time, bpm: x.beatsPerMinute })));
      }
    }
    records.heartRate = samples;
  });
  await attempt("Steps", async () => {
    records.steps = (await readAll("Steps", from, to)).map((r) => ({ ...originOf(r.metadata), start: r.startTime, end: r.endTime, count: r.count }));
  });
  await attempt("ExerciseSession", async () => {
    records.exercise = (await readAll("ExerciseSession", from, to)).map((r) => ({ ...originOf(r.metadata), start: r.startTime, end: r.endTime }));
  });

  const seen = new Map<string, HealthOrigin>();
  for (const list of Object.values(records) as HealthOrigin[][]) for (const o of list) seen.set(`${o.source}\u0001${o.device}`, { source: o.source, device: o.device });
  return { records, sources: [...seen.values()], readable };
}
