import { changeRefusal, type CoachChange } from "@barpath/core";
import { useRef, useState } from "react";
import { coach } from "./coach";
import { onServerPlans, usePlans } from "./plans";

/** Accepting, rejecting and undoing one coach change: what runs, what went wrong, and why it can't be done. */
export function useDecision(change: CoachChange, onDone: () => void) {
  const [busy, setBusy] = useState<"accept" | "reject" | "undo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const refusal = changeRefusal(change, usePlans());

  async function run(what: "accept" | "reject" | "undo", action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(what);
    setError(null);
    try {
      await action();
      onDone();
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  // Refused on the server: the plans loaded after it bring the refusal line.
  const settle = () => onServerPlans(() => coach.settlePlan(change));
  return {
    busy,
    error,
    refusal,
    accept: () => run("accept", settle),
    reject: () => run("reject", () => onServerPlans(() => coach.rejectPlan(change))),
    undo: () => run("undo", () => (change.kind === "profile" ? coach.undoProfile(change) : change.status === "rejected" ? coach.reopenPlan(change) : settle())),
  };
}
