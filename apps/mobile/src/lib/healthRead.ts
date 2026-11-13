import { mergedSleepSpans, rawReadStart, type BpmRecord, type HealthOrigin, type HealthRecords, type HealthType, type SleepSession, type SleepStageName } from "@barpath/core";
import { readRecords, SleepStageType, type Metadata, type RecordResult, type RecordType } from "react-native-health-connect";

/** The Health Connect record type behind each of ours: read access only, never write. */
export const HC_TYPE = {
  hrv: "HeartRateVariabilityRmssd",
  sleep: "SleepSession",
  rhr: "RestingHeartRate",
  heartRate: "HeartRate",
  steps: "Steps",
  exercise: "ExerciseSession",
} as const satisfies Record<HealthType, RecordType>;

/** Heart rate series can start before the sleep span they cover; samples outside it are dropped later. */
const HOUR_MS = 3_600_000;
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

interface Zone {
  totalSeconds?: number;
}
/** The module returns these on records whose typings omit them. */
interface Zoned {
  startZoneOffset?: Zone | null;
  endZoneOffset?: Zone | null;
}
const offsetMin = (z: Zone | null | undefined) => (z?.totalSeconds === undefined ? {} : { offset: z.totalSeconds / 60 });
const spanOffsets = (rec: object) => {
  const r = rec as Zoned;
  return {
    ...(r.startZoneOffset?.totalSeconds === undefined ? {} : { startOffset: r.startZoneOffset.totalSeconds / 60 }),
    ...(r.endZoneOffset?.totalSeconds === undefined ? {} : { endOffset: r.endZoneOffset.totalSeconds / 60 }),
  };
};

function originOf(meta: Metadata | undefined): HealthOrigin {
  const d = meta?.device;
  return { source: meta?.dataOrigin || "unknown", device: [d?.manufacturer, d?.model].filter(Boolean).join(" ") };
}

async function readAll<T extends HealthType>(type: T, from: Date, to: Date): Promise<RecordResult<(typeof HC_TYPE)[T]>[]> {
  const out: RecordResult<(typeof HC_TYPE)[T]>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const timeRangeFilter = { operator: "between", startTime: from.toISOString(), endTime: to.toISOString() } as const;
    const r = await readRecords(HC_TYPE[type], { timeRangeFilter, pageSize: PAGE_SIZE, pageToken });
    out.push(...(r.records as RecordResult<(typeof HC_TYPE)[T]>[]));
    if (!r.pageToken || !r.records.length) break;
    pageToken = r.pageToken;
  }
  return out;
}

export interface HealthRead {
  records: HealthRecords;
  sources: HealthOrigin[];
  /** Types a read was tried for (heart rate needs sleep granted too). */
  attempted: Set<HealthType>;
  /** Types that were read completely. */
  ok: Set<HealthType>;
}

/**
 * Reads each type from a day before its own window start (see rawReadStart). A type that fails is
 * left out of `ok`, so any subset works and a failure never moves that type's last-sync forward.
 * HRV and heart rate lean on sleep sessions, so they fail with sleep. Heart rate is read only
 * inside merged sleep spans: that is all rhr_sleep uses.
 */
export async function readHealth(from: Partial<Record<HealthType, Date>>, to: Date): Promise<HealthRead> {
  const records: HealthRecords = {};
  const attempted = new Set<HealthType>();
  const ok = new Set<HealthType>();
  const raw = (t: HealthType) => rawReadStart(from[t]!);
  const attempt = async (type: HealthType, use: () => Promise<void>) => {
    if (!from[type]) return;
    attempted.add(type);
    try {
      await use();
      ok.add(type);
    } catch {
      // not readable right now: this type keeps its old last-sync and is read again next time
    }
  };

  const sleepFrom = [from.sleep, from.hrv, from.heartRate].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0];
  if (sleepFrom && from.sleep) {
    await attempt("sleep", async () => {
      records.sleep = (await readAll("sleep", rawReadStart(sleepFrom), to)).map(
        (r): SleepSession => ({
          ...originOf(r.metadata),
          start: r.startTime,
          end: r.endTime,
          ...spanOffsets(r),
          ...(r.stages?.length ? { stages: r.stages.map((s) => ({ start: s.startTime, end: s.endTime, stage: STAGES[s.stage] ?? "unknown" })) } : {}),
        }),
      );
    });
  }
  const sleepOk = !from.sleep || ok.has("sleep");

  if (from.hrv && !sleepOk) attempted.add("hrv");
  else {
    await attempt("hrv", async () => {
      records.hrv = (await readAll("hrv", raw("hrv"), to)).map((r) => ({ ...originOf(r.metadata), ...offsetMin(r.zoneOffset), time: r.time, ms: r.heartRateVariabilityMillis }));
    });
  }
  await attempt("rhr", async () => {
    records.rhr = (await readAll("rhr", raw("rhr"), to)).map((r): BpmRecord => ({ ...originOf(r.metadata), ...offsetMin(r.zoneOffset), time: r.time, bpm: r.beatsPerMinute }));
  });
  if (from.heartRate && from.sleep && !sleepOk) attempted.add("heartRate");
  if (from.heartRate && from.sleep && sleepOk) {
    await attempt("heartRate", async () => {
      const samples: BpmRecord[] = [];
      const since = raw("heartRate").getTime();
      for (const span of mergedSleepSpans(records.sleep).filter((s) => Date.parse(s.end) >= since)) {
        for (const r of await readAll("heartRate", new Date(Date.parse(span.start) - HOUR_MS), new Date(span.end))) {
          samples.push(...r.samples.map((x) => ({ ...originOf(r.metadata), time: x.time, bpm: x.beatsPerMinute })));
        }
      }
      records.heartRate = samples;
    });
  }
  await attempt("steps", async () => {
    records.steps = (await readAll("steps", raw("steps"), to)).map((r) => ({ ...originOf(r.metadata), ...spanOffsets(r), start: r.startTime, end: r.endTime, count: r.count }));
  });
  await attempt("exercise", async () => {
    records.exercise = (await readAll("exercise", raw("exercise"), to)).map((r) => ({ ...originOf(r.metadata), ...spanOffsets(r), start: r.startTime, end: r.endTime }));
  });

  const seen = new Map<string, HealthOrigin>();
  for (const list of Object.values(records) as HealthOrigin[][]) for (const o of list) seen.set(`${o.source}|${o.device}`, { source: o.source, device: o.device });
  return { records, sources: [...seen.values()], attempted, ok };
}
