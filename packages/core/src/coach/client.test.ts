import { describe, expect, it } from "vitest";
import { createCoachClient, coachErrorMessage, sseEvents, type CoachBackend, type CoachEvent } from "./client";
import { diffSessions, isStale, setsText, withSessions } from "./diff";
import type { Plan, PlanSession } from "../plan";

const bytes = (...parts: string[]) =>
  (async function* () {
    for (const p of parts) yield new TextEncoder().encode(p);
  })();

describe("sseEvents", () => {
  it("joins lines split across chunks and skips junk", async () => {
    const out: unknown[] = [];
    for await (const e of sseEvents(bytes('data: {"type":"te', 'xt","delta":"hi"}\n\n: ping\n\ndata: nope\n\ndata: {"type":"done"}')) ) out.push(e);
    expect(out).toEqual([{ type: "text", delta: "hi" }, null, { type: "done" }]);
  });
});

function backend(res: Response | Error, db: unknown = {}): CoachBackend & { calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  return {
    url: "https://api.test",
    anonKey: "anon",
    accessToken: async () => "jwt",
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (res instanceof Error) throw res;
      return res;
    }) as typeof fetch,
    from: () => db,
    calls,
  };
}

const run = async (b: CoachBackend | null) => {
  const events: CoachEvent[] = [];
  await createCoachClient(b).send("hi", (e) => events.push(e));
  return events;
};

describe("send", () => {
  it("posts with the lifter's token and relays events", async () => {
    const b = backend(new Response('data: {"type":"text","delta":"yo"}\n\ndata: {"type":"done"}\n\n'));
    expect(await run(b)).toEqual([{ type: "text", delta: "yo" }, { type: "done" }]);
    expect(b.calls[0]!.url).toBe("https://api.test/functions/v1/coach");
    expect((b.calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer jwt");
  });
  it("turns failures into error events with the server's code", async () => {
    expect(await run(backend(Response.json({ error: "no_key" }, { status: 409 })))).toEqual([{ type: "error", status: 409, detail: "no_key" }]);
    expect(await run(backend(new Error("offline")))).toEqual([{ type: "error", status: 0 }]);
    expect(await run(null)).toEqual([{ type: "error", status: 401 }]);
  });
  it("sends the quoted message and the partial reply, and stays quiet when aborted", async () => {
    const b = backend(new Response('data: {"type":"done"}\n\n'));
    await createCoachClient(b).send("why?", () => {}, { replyTo: "m1", partial: "Bench is fine." });
    expect(JSON.parse(String(b.calls[0]!.init.body))).toMatchObject({ message: "why?", replyTo: "m1", partial: "Bench is fine." });
    let accepted = 0;
    await createCoachClient(backend(new Response('data: {"type":"done"}\n\n'))).send("hi", () => {}, { onAccepted: () => accepted++ });
    await createCoachClient(backend(Response.json({ error: "no_key" }, { status: 409 }))).send("hi", () => {}, { onAccepted: () => accepted++ });
    expect(accepted).toBe(1);
    const ac = new AbortController();
    ac.abort();
    const events: CoachEvent[] = [];
    await createCoachClient(backend(new Error("aborted"))).send("hi", (e) => events.push(e), { signal: ac.signal });
    expect(events).toEqual([]);
  });
  it("explains the common codes", () => {
    expect(coachErrorMessage("no_key")).toMatch(/Profile/);
    expect(coachErrorMessage(429)).toMatch(/quickly/);
    expect(coachErrorMessage(undefined)).toMatch(/couldn't/);
  });
});

const session = (id: string, name: string, ex: PlanSession["exercises"]): PlanSession => ({ id, name, exercises: ex });
const bench = (n: number, w?: number) => ({ exerciseId: "bench", sets: Array.from({ length: n }, () => ({ reps: 5, weight: w })) });

describe("diffSessions", () => {
  it("describes added, removed and changed work", () => {
    const before = [session("a", "Push", [bench(3, 100), { exerciseId: "ohp", sets: [{ reps: 8 }] }]), session("b", "Pull", [])];
    const after = [session("a", "Push", [bench(4, 100), { exerciseId: "squat", sets: [{ reps: 5 }] }]), session("c", "Legs", [bench(1)])];
    const lines = diffSessions(before, after);
    expect(lines.map((l) => `${l.kind}|${l.session}|${l.text}`)).toEqual([
      "changed|Push|Bench press: 3×5 @ 100 kg → 4×5 @ 100 kg",
      "added|Push|Back squat: 1×5",
      "removed|Push|Overhead press: 1×8",
      "added|Legs|New session with 1 exercises",
      "removed|Pull|Session removed",
    ]);
  });
  it("is empty when nothing changed", () => expect(diffSessions([session("a", "A", [bench(3)])], [session("a", "A", [bench(3)])])).toEqual([]));
  it("groups identical sets", () => expect(setsText([{ reps: 8, kind: "warmup" }, { reps: 5, weight: 100, rir: 2 }, { reps: 5, weight: 100, rir: 2 }])).toBe("1×8 (warmup), 2×5 @ 100 kg RIR 2"));
});

describe("plan swaps", () => {
  const plan: Plan = { id: "p", name: "P", trainingDays: [], active: true, sessions: [session("a", "A", [bench(3)])], updatedAt: "t0" };
  it("detects an edited plan and swaps sessions", () => {
    expect(isStale(plan.sessions, plan)).toBe(false);
    expect(isStale([], plan)).toBe(true);
    expect(withSessions(plan, [], "t1")).toMatchObject({ sessions: [], updatedAt: "t1", id: "p" });
  });
});

import { coachEventMessage } from "./client";

describe("coachEventMessage", () => {
  const err = (status: number, detail?: string) => ({ type: "error" as const, status, detail });
  it("prefers the function's code, then the provider's status", () => {
    expect(coachEventMessage(err(409, "no_key"))).toMatch(/Profile/);
    expect(coachEventMessage(err(503, "This model is currently experiencing high demand"))).toMatch(/busy/);
    expect(coachEventMessage(err(401, "API key not valid"))).toMatch(/rejected your key/);
    expect(coachEventMessage(err(0))).toMatch(/reach the coach/);
    expect(coachEventMessage(err(500, "server_error"))).toMatch(/our side/);
    expect(coachEventMessage(err(500))).not.toMatch(/key/);
    expect(coachEventMessage(err(500, "cannot_use_key"))).toMatch(/saved key/);
    expect(coachEventMessage(err(402, "monthly_limit"))).toMatch(/limit/);
    expect(coachEventMessage(err(400, "Request contains an invalid argument"))).toMatch(/couldn't answer/);
  });
});

describe("history", () => {
  it("returns messages oldest first and keeps a question's options", async () => {
    const rows = [
      { id: "2", role: "assistant", content: "How many days?", created_at: "t2", ask: { question: "How many days?", options: ["3 days", "4 days"] }, reply_to: "1" },
      { id: "1", role: "user", content: "plan please", created_at: "t1", ask: null, reply_to: null },
    ];
    const chain = { select: () => chain, order: () => chain, limit: async () => ({ data: rows, error: null }) };
    const msgs = await createCoachClient({ ...backend(new Response("")), from: () => chain }).history();
    expect(msgs.map((m) => m.id)).toEqual(["1", "2"]);
    expect(msgs[0]).not.toHaveProperty("options");
    expect(msgs[1]!.options).toEqual(["3 days", "4 days"]);
    expect(msgs[1]!.replyTo).toBe("1");
    expect(msgs[0]).not.toHaveProperty("replyTo");
  });
});
