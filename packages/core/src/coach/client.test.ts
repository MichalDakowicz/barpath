import { describe, expect, it } from "vitest";
import { anotherMayAnswer, createCoachClient, coachErrorMessage, sseEvents, type CoachBackend, type CoachEvent } from "./client";
import { diffSessions, setsText } from "./diff";
import type { PlanSession } from "../plan";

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
    expect(await run(null)).toEqual([{ type: "error", status: 401, detail: "not_signed_in" }]);
  });
  // Bug: a session that ran out reads as "the provider rejected your key" and "another one can answer".
  it("says sign in when there is no session, whoever notices", async () => {
    const noToken = { ...backend(new Response("")), accessToken: async () => null };
    const gateway = backend(Response.json({ message: "Unauthorized" }, { status: 401 }));
    for (const b of [noToken, gateway]) {
      const [e] = (await run(b)) as Extract<CoachEvent, { type: "error" }>[];
      expect(coachEventMessage(e!, "gemini")).toMatch(/Sign in/);
      expect(anotherMayAnswer(e!)).toBe(false);
    }
  });
  // Bug: a proxy closes the stream in the middle; it ends without an error and the half answer passes for a whole one.
  it("reports a stream that stops before its end as a dropped connection", async () => {
    expect((await run(backend(new Response('data: {"type":"text","delta":"yo"}\n\n')))).at(-1)).toEqual({ type: "error", status: 0, dropped: true });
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
    expect(lines.map((l) => [l.kind, l.session, l.name, l.was, l.now].join("|"))).toEqual([
      "changed|Push|Bench press|3×5|4×5 @ 100 kg",
      "added|Push|Back squat||1×5",
      "removed|Push|Overhead press|1×8|",
      "added|Legs|New session||Bench press 1×5",
      "removed|Pull|Session removed||",
    ]);
  });
  it("is empty when nothing changed", () => expect(diffSessions([session("a", "A", [bench(3)])], [session("a", "A", [bench(3)])])).toEqual([]));
  it("groups identical sets", () => expect(setsText([{ reps: 8, kind: "warmup" }, { reps: 5, weight: 100, rir: 2 }, { reps: 5, weight: 100, rir: 2 }])).toBe("1×8 (warmup), 2×5 @ 100 kg RIR 2"));
});

import { coachEventMessage } from "./client";

describe("coachEventMessage", () => {
  const err = (status: number, detail?: string) => ({ type: "error" as const, status, detail });
  it("prefers the function's code, then the provider's status", () => {
    expect(coachEventMessage(err(409, "no_key"))).toMatch(/Profile/);
    expect(coachEventMessage(err(503, "This model is currently experiencing high demand"))).toMatch(/busy/);
    expect(coachEventMessage(err(401, "API key not valid"))).toMatch(/refused your key/);
    expect(coachEventMessage(err(0))).toMatch(/reach the coach/);
    expect(coachEventMessage(err(500, "server_error"))).toMatch(/our side/);
    expect(coachEventMessage(err(500))).not.toMatch(/key/);
    expect(coachEventMessage(err(500, "cannot_use_key"))).toMatch(/saved key/);
    expect(coachEventMessage(err(402, "monthly_limit"))).toMatch(/limit/);
  });

  // Bug: a refused key does not say whose, and Gemini's, which comes as a 400, reads as "couldn't answer" without a reason.
  it("names the provider and its reason", () => {
    for (const [status, detail] of [[400, "API key not valid. Please pass a valid API key."], [400, "API key expired. Please renew the API key."], [401, "invalid x-api-key"], [401, undefined]] as const)
      expect(coachEventMessage(err(status, detail), "gemini"), detail).toBe("Gemini refused your key. Check it on Profile → Coach.");
    expect(coachEventMessage(err(400, "Request contains an invalid argument"), "gemini")).toBe("Gemini couldn't answer. It says: Request contains an invalid argument");
    expect(coachEventMessage(err(401), "custom")).toMatch(/^The AI provider refused/);
    expect(coachEventMessage(err(413, "too_large"), "gemini")).toMatch(/too long/);
  });
});

describe("coachEventMessage about the model", () => {
  const say = (status: number, detail: string, provider?: string) => coachEventMessage({ type: "error", status, detail }, provider);

  // Bug: a retired model reads as "check your key", so the lifter replaces a good key and nothing changes.
  it("points to Change model when the provider no longer serves it, in each provider's words", () => {
    for (const [status, detail] of [
      [404, "models/gemini-1.5-pro is not found for API version v1main, or is not supported for generateContent."],
      [404, "This model models/gemini-2.0-flash is no longer available to new users."],
      [404, "No endpoints found for google/gemini-2.5-flash."],
      [400, "foo/bar is not a valid model ID"],
      [400, "The model `llama-3.3-70b-versatile` has been decommissioned and is no longer supported."],
      [404, "The model `x` does not exist or you do not have access to it."],
      [404, 'model "qwen3" not found, try pulling it first'],
    ] as const)
      expect(say(status, detail), detail).toMatch(/Change model on Profile/);
    for (const [status, detail] of [[400, "Please pass a valid API key"], [404, "Not Found"], [400, "Function call `FC1` is missing a `thought_signature`."], [500, "model not found"]] as const)
      expect(say(status, detail), detail).not.toMatch(/Change model/);
  });

  // Bug: no credit left reads as a bad key or as "busy", so the lifter replaces a good key or waits for nothing.
  it("points to the provider's billing page when the money there is used up", () => {
    for (const [status, detail] of [
      [400, "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."],
      [400, "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."],
      [429, "You have reached your API usage limits: your organization has crossed its monthly API usage threshold"],
      [400, "Your credit balance is too low to access the Anthropic API."],
      [402, "There is an issue with your billing"],
    ] as const)
      expect(say(status, detail, "anthropic"), detail).toMatch(/run out.*platform\.claude\.com\/spending\/billing/);
    expect(say(402, "This request requires more credits", "openrouter")).toMatch(/openrouter\.ai\/settings\/credits/);
    expect(say(403, "Key limit exceeded (monthly limit)", "openrouter")).toMatch(/run out/);
    // Barpath's own limit, a quota, a busy provider and a bad key stay what they are.
    expect(say(402, "monthly_limit", "anthropic")).toMatch(/this month's AI limit/);
    expect(say(429, "You exceeded your current quota, please check your plan and billing details.", "gemini")).toMatch(/quota is used up/);
    expect(say(429, "Number of requests has exceeded your rate limit", "anthropic")).toMatch(/busy/);
    expect(say(403, "Permission denied", "gemini")).toMatch(/^Gemini refused your key/);
  });

  // Bug: "try again in a moment" on a daily limit, so the lifter retries all evening instead of switching.
  it("says a quota is used up, apart from a provider that is only busy, and never offers Claude another model", () => {
    const groq = "Request too large for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Requested 12000";
    for (const [status, detail] of [[429, "You exceeded your current quota, please check your plan"], [429, "Rate limit exceeded: free-models-per-day"], [429, "Rate limit reached for model `x` on tokens per day (TPD)"], [413, groq]] as const)
      expect(say(status, detail, "groq"), detail).toMatch(/quota is used up.*Change model/);
    expect(say(429, "Provider returned error", "openrouter")).toMatch(/busy/);
    expect(say(429, "This request would exceed your organization's rate limit of 50,000 input tokens per minute", "anthropic")).toMatch(/busy/);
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
    // As a database without the column gives them.
    expect(msgs[1]).not.toHaveProperty("blocks");
  });

  // Bug: the app names a column that the database does not have yet, or that was taken out again, and no chat loads.
  it("reads pictures without asking for their column by name", async () => {
    const block = { id: "b", v: 1, component: "x", text: "Bench." };
    const row = { id: "1", role: "assistant", content: "Look.", created_at: "t1", ask: null, reply_to: null, blocks: [block, 5] };
    const chain = { select: (columns: string) => (expect(columns).toBe("*"), chain), order: () => chain, limit: async () => ({ data: [row], error: null }) };
    expect((await createCoachClient({ ...backend(new Response("")), from: () => chain }).history())[0]!.blocks).toEqual([block]);
  });
});
