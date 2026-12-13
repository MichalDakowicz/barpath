import type { Checkin, Score } from "./checkin";
import type { MetricSample } from "./health";

export const READINESS_METRICS = ["hrv_rmssd", "rhr", "rhr_sleep", "sleep_min"] as const;
export const BASELINE_COLUMNS = "kind, metric_kind, source, mean, sd, n, window_end, computed_at";

export interface Baseline {
  kind: "hrv_rmssd" | "rhr" | "sleep_min";
  metric_kind: (typeof READINESS_METRICS)[number];
  source: string;
  mean: number;
  sd: number;
  n: number;
  /** Last calendar day included in the baseline window. */
  window_end: string;
  computed_at: string;
}

export type ReadinessSample = MetricSample & { updated_at: string };
type ReadinessKind = Baseline["kind"] | "checkin";
export type ReadinessVerdict = "normal" | "lighter" | "pr";

interface ReadinessPart {
  kind: ReadinessKind;
  z: number;
  /** Fraction of the score's weight after accounting for missing parts. */
  weight: number;
  value: number;
  baseline: Baseline | null;
}

export interface ReadinessResult {
  score: number;
  verdict: ReadinessVerdict;
  parts: ReadinessPart[];
  reason: string;
}

interface ReadinessInput {
  baselines: readonly Baseline[];
  today: { hrv?: number; rhr?: number; sleepMin?: number };
  checkin?: { stress?: Score; fatigue?: Score; sleptHours?: number };
}

const WEIGHTS: Record<ReadinessKind, number> = { hrv_rmssd: 35, rhr: 20, sleep_min: 25, checkin: 20 };
// A flat or nearly flat history still needs a meaningful change to move the score.
const SD_FLOOR: Record<Baseline["kind"], number> = { hrv_rmssd: 1, rhr: 1, sleep_min: 15 };
const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const finite = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value);
const validRating = (value: number | undefined): value is Score => finite(value) && Number.isInteger(value) && value >= 1 && value <= 5;

function reasonFor(part: ReadinessPart, checkin: ReadinessInput["checkin"]): string {
  const { kind, value, baseline } = part;
  if (kind === "sleep_min") {
    const minutes = Math.round(value);
    const remainder = minutes % 60;
    return `slept ${Math.floor(minutes / 60)}h${remainder ? String(remainder).padStart(2, "0") : ""}`;
  }
  if (kind === "checkin") {
    const stress = checkin?.stress;
    const fatigue = checkin?.fatigue;
    return validRating(stress) && (!validRating(fatigue) || stress >= fatigue) ? `stress ${stress}` : `fatigue ${fatigue}`;
  }
  const label = kind === "hrv_rmssd" ? "HRV" : baseline?.metric_kind === "rhr_sleep" ? "sleep heart rate" : "resting heart rate";
  const delta = value - baseline!.mean;
  return `${label} ${delta === 0 ? "at" : delta < 0 ? "below" : "above"} usual`;
}

export function readinessScore({ baselines, today, checkin }: ReadinessInput): ReadinessResult | null {
  const values = {
    hrv_rmssd: today.hrv,
    rhr: today.rhr,
    sleep_min: today.sleepMin ?? (finite(checkin?.sleptHours) ? checkin.sleptHours * 60 : undefined),
  };
  const parts: ReadinessPart[] = [];
  for (const baseline of baselines) {
    const { kind, mean, sd } = baseline;
    const value = values[kind];
    if (!finite(value) || value < 0 || !finite(mean) || !finite(sd) || sd < 0) continue;
    const delta = kind === "rhr" ? mean - value : value - mean;
    // Extra sleep helps up to one SD. Bound every signal so one outlier can't dominate.
    const z = Math.max(-2, Math.min(kind === "sleep_min" ? 1 : 2, delta / Math.max(sd, SD_FLOOR[kind])));
    parts.push({ kind, z, value, weight: WEIGHTS[kind], baseline });
  }
  const ratings = [checkin?.stress, checkin?.fatigue].filter(validRating);
  if (ratings.length) {
    const value = average(ratings);
    parts.push({ kind: "checkin", z: (3 - value) / 2, value, weight: WEIGHTS.checkin, baseline: null });
  }
  if (!parts.length) return null;

  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  for (const part of parts) part.weight /= totalWeight;
  const contribution = (part: ReadinessPart) => part.z * part.weight;
  const score = Math.round(50 + 25 * parts.reduce((sum, part) => sum + contribution(part), 0));
  // 50 is baseline. A shift of roughly half a weighted SD gives lighter (0–37) or PR (63–100).
  const verdict = score <= 37 ? "lighter" : score >= 63 ? "pr" : "normal";
  const ranked = [...parts].sort((a, b) => contribution(a) - contribution(b));
  const below = ranked.filter((part) => part.z < 0);
  const reason = (below.length ? below.slice(0, 2) : ranked.slice(0, 1)).map((part) => reasonFor(part, checkin)).join(", ");
  return { score, verdict, parts, reason };
}

/** Sleep samples belong to their wake-up day. Match the baseline's app and exact metric,
 * including when resting HR uses the sleep-derived signal. */
export function readinessForDay(
  day: string, baselines: readonly Baseline[], samples: readonly ReadinessSample[], checkin?: Checkin,
): ReadinessResult | null {
  // The nightly job uses UTC dates. A local day behind UTC must never be scored against itself.
  const past = baselines.filter((b) => b.window_end < day);
  const today = samples.filter((s) => s.day === day && Number.isFinite(s.value) && s.value > 0);
  const value = (kind: Baseline["kind"]) => {
    const baseline = past.find((b) => b.kind === kind);
    if (!baseline) return undefined;
    return today.filter((s) => s.kind === baseline.metric_kind && s.source === baseline.source)
      .sort((a, b) => a.updated_at === b.updated_at
        ? Number(a.device > b.device) - Number(a.device < b.device)
        : a.updated_at > b.updated_at ? -1 : 1)[0]?.value;
  };
  return readinessScore({
    baselines: past,
    today: { hrv: value("hrv_rmssd"), rhr: value("rhr"), sleepMin: value("sleep_min") },
    checkin: checkin?.day === day ? { stress: checkin.stress, fatigue: checkin.fatigue, sleptHours: checkin.sleepH } : undefined,
  });
}

export function readinessCopy(result: ReadinessResult): string {
  switch (result.verdict) {
    case "lighter": return `Take it lighter: drop a set or 5% (${result.reason}).`;
    case "pr": return "Good day for a PR attempt.";
    case "normal": return "Normal day: train as planned.";
  }
}
