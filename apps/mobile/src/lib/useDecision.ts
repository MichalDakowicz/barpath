import { changeRefusal, type CoachChange } from "@barpath/core";
import { useRef, useState } from "react";
import { coach } from "./coach";
import { onServerPlans, usePlans } from "./plans";

/** Accepting, rejecting and undoing one coach change: what runs, what went wrong, and why it can't be done. */
export function useDecision(change: CoachChange, onDone: () => void) {
  const [busy, setBusy] = useState<"accept" | "reject" | "undo" | null>(null);
  // Belongs to the status it was met in: once the card has moved on, it is over.
  const [fault, setFault] = useState<{ status: CoachChange["status"]; text: string } | null>(null);
  const error = fault?.status === change.status ? fault.text : null;
  const running = useRef(false);
  const refusal = changeRefusal(change, usePlans());

  async function run(what: "accept" | "reject" | "undo", action: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(what);
    setFault(null);
    try {
      await action();
      onDone();
    } catch {
      setFault({ status: change.status, text: "That didn't go through. Check your connection and try again." });
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  // Refused on the server: the plans loaded after it bring the refusal line. Without them, say that nothing was done.
  async function settle() {
    const { result, loaded } = await onServerPlans(() => coach.settlePlan(change));
    if (!result && !loaded) throw new Error("refused");
  }
  return {
    busy,
    error,
    refusal,
    accept: () => run("accept", settle),
    reject: () => run("reject", () => onServerPlans(() => coach.rejectPlan(change))),
    undo: () => run("undo", () => (change.kind === "profile" ? coach.undoProfile(change) : change.status === "rejected" ? coach.reopenPlan(change) : settle())),
  };
}
