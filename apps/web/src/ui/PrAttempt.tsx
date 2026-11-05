import { useState } from "react";
import { kg, maxDayPlan, PR_GUIDE, PR_VERDICT_TITLE, prReadiness, type Exercise, type LoggedSet, type PrVerdict, type Profile } from "@barpath/core";
import { perSideText } from "./Barbell";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

const ACCENT: Record<PrVerdict, string> = { go: "green", careful: "yellow", wait: "red" };

/** "Should I try a PR today?": sleep check, max-day attempts for this lift, and when it makes sense. */
export function PrAttempt({ lift, sets, profile }: { lift: Exercise; sets: LoggedSet[]; profile: Profile }) {
  const [sleep, setSleep] = useState({ hours: "", score: "" });
  const check = prReadiness({ sleepHours: num(sleep.hours), sleepScore: num(sleep.score), sets });
  const plan = maxDayPlan(sets, profile.bar_kg, profile.plates, lift.barbell);

  return (
    <section className="section" aria-labelledby="try-pr">
      <div className="section-head">
        <h2 className="h2" id="try-pr">
          Try a PR?
        </h2>
        <span>sleep check + attempts</span>
      </div>
      <div className="try-pr">
        <div className="try-pr-inputs">
          <label>
            <span className="setting-label">Slept last night, h</span>
            <input className="text-input" inputMode="decimal" placeholder="7.5" maxLength={4} value={sleep.hours} onChange={(e) => setSleep({ ...sleep, hours: e.target.value })} />
          </label>
          <label>
            <span className="setting-label">Sleep score (optional)</span>
            <input className="text-input" inputMode="numeric" placeholder="0–100" maxLength={3} value={sleep.score} onChange={(e) => setSleep({ ...sleep, score: e.target.value.replace(/[^0-9]/g, "") })} />
          </label>
        </div>
        <div className={`card ${ACCENT[check.verdict]}`} aria-live="polite">
          <span className="label">Verdict</span>
          <span className="try-pr-title">{PR_VERDICT_TITLE[check.verdict]}</span>
          <ul className="try-pr-reasons">
            {check.reasons.map((r) => (
              <li key={r.text}>{r.text}</li>
            ))}
          </ul>
        </div>
      </div>

      {plan && (
        <ol className="sets attempts">
          {plan.warmups.length > 0 && (
            <li>
              <span className="n">WU</span>
              <span className="muted">Warm-ups: {plan.warmups.map((w) => `${kg(w.weight)}×${w.reps}`).join(", ")}, then a single near the opener</span>
            </li>
          )}
          {plan.attempts.map((a, i) => (
            <li key={a.name}>
              <span className="n">#{i + 1}</span>
              <span>
                <span className="w">{kg(a.weight)} kg</span> <span className="muted">{a.name}{a.plates.length ? ` · ${perSideText(a.plates)}` : ""}</span>
              </span>
              {i === 2 && <span className="badge">PR</span>}
            </li>
          ))}
        </ol>
      )}

      <details className="try-pr-guide">
        <summary>When to try a PR</summary>
        <ul>
          {PR_GUIDE.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
