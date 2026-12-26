import { CLAUDE_PROVIDER } from "../claude";
import { keyRefused, llmProviderSays, modelNotServed, outOfMoney, outOfMoneyMessage } from "../llm";
import { localDay } from "../prEntry";
import { readBlocks, withBlocks, type ChatBlock, type PlacedBlock } from "./chatBlocks";
import { plainText } from "./plainText";
import { alreadyWritten, writePlanChange } from "./planChange";

/** One message of the chat, as stored. */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: string;
  /** A question with tappable answers; `content` is the question. */
  options?: string[];
  /** The message this one quotes (the lifter's reply-to, or the coach answering a quoted message). */
  replyTo?: string;
  /** The lifter cut the coach off here. */
  interrupted?: boolean;
  /** What the coach shows under it. */
  blocks?: ChatBlock[];
}

/** What the coach streams back while it works. */
export type CoachEvent = { type: "text"; delta: string } | { type: "tool"; name: string } | ({ type: "block" } & PlacedBlock) | { type: "done" } | { type: "error"; status: number; detail?: string; /** The connection broke; the server did not report this itself. */ dropped?: boolean };

export type ChangeStatus = "proposed" | "applied" | "rejected" | "undone";

/** A coach change: a plan proposal to accept, or a profile change already made. */
export interface CoachChange {
  id: string;
  kind: "plan" | "profile";
  status: ChangeStatus;
  summary: string;
  planId: string | null;
  before: unknown;
  after: unknown;
  at: string;
  /** When the status last changed: the accept time of an applied change. */
  updatedAt: string;
}

export interface CoachBackend {
  /** Base URL of the Supabase project (no trailing slash). */
  url: string;
  anonKey: string;
  accessToken(): Promise<string | null>;
  /** `fetch` that can stream a response body; the platform one on the web, expo's on the phone. */
  fetch: typeof fetch;
  // The Supabase query builder; typed loosely here so core does not depend on the library.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

/** Message for a coach error code from the function or the provider. */
export function coachErrorMessage(code: string | number | undefined): string {
  switch (code) {
    case "no_key":
    case 409:
      return "Connect your own AI key on Profile → Coach first.";
    case "rate_limited":
    case 429:
      return "You're sending messages quickly. Wait a moment and try again.";
    case "not_signed_in":
    case 401:
      return "Sign in to talk to the coach.";
    case "not_configured":
    case 503:
      return "The coach isn't set up on the server yet.";
    case "server_error":
    case 500:
      return "The coach hit a problem on our side. Try again in a moment.";
    case "cannot_use_key":
      return "The coach couldn't use your saved key. Check it on Profile → Coach.";
    case "monthly_limit":
      return "You've reached this month's AI limit. Raise it on Profile → Coach, or wait for the new month.";
    case "bad_message":
    case "too_large":
      return "That message is empty or too long (up to 2000 characters).";
    default:
      return "The coach couldn't answer. Check your key on Profile → Coach and try again.";
  }
}

const FUNCTION_CODES = ["no_key", "rate_limited", "not_signed_in", "not_configured", "bad_message", "server_error", "cannot_use_key", "monthly_limit", "too_large"];

/** True when the failure is this provider's (its limit, key or service), so another connected one may answer. */
export function anotherMayAnswer(e: Extract<CoachEvent, { type: "error" }>): boolean {
  if (e.detail === "monthly_limit" || e.detail === "cannot_use_key") return true;
  return e.status !== 0 && !(e.detail && FUNCTION_CODES.includes(e.detail));
}

// A used-up allowance, unlike a provider that is only busy. Groq answers 413 when one message is over the minute's tokens.
const quotaUsedUp = (e: { status: number; detail?: string }) =>
  (e.status === 429 || e.status === 413) && /quota|per[ -](day|minute)|rate limit (reached|exceeded)|resource .*exhausted/i.test(e.detail ?? "");

/** The message for an error event: the function's own code when it sent one, else what the provider's status says. `provider` is who was asked. */
export function coachEventMessage(e: Extract<CoachEvent, { type: "error" }>, provider?: string): string {
  if (e.detail && FUNCTION_CODES.includes(e.detail)) return coachErrorMessage(e.detail);
  if (outOfMoney(e.status, e.detail)) return outOfMoneyMessage(provider);
  const who = llmProviderSays(provider);
  // Claude's models are fixed, so there is no other to choose.
  if (provider !== CLAUDE_PROVIDER) {
    if (modelNotServed(e.status, e.detail)) return `${who} doesn't offer the model you saved. Choose another with Change model on Profile → Coach.`;
    if (quotaUsedUp(e)) return "This model's daily or per-minute quota is used up. Another model may still answer: choose one with Change model on Profile → Coach.";
  }
  if (e.status === 0) return "Couldn't reach the coach. Check your connection and try again.";
  if (e.status === 503 || e.status === 429 || e.status === 529) return `${who} is busy right now. Try again in a moment.`;
  if (keyRefused(e.status, e.detail)) return `${who} refused your key. Check it on Profile → Coach.`;
  if (e.detail && e.status >= 400 && e.status < 500) return `${who} couldn't answer. It says: ${e.detail}`;
  return coachErrorMessage(e.status);
}

/** Splits a server-sent-events body into the JSON payloads of its `data:` lines. */
export async function* sseEvents(body: AsyncIterable<Uint8Array>): AsyncGenerator<unknown> {
  const decoder = new TextDecoder();
  let pending = "";
  const lines = function* (flush: boolean) {
    let nl: number;
    while ((nl = pending.indexOf("\n")) >= 0) {
      yield pending.slice(0, nl).trim();
      pending = pending.slice(nl + 1);
    }
    if (flush && pending.trim()) yield pending.trim();
  };
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    for (const line of lines(false)) if (line.startsWith("data:")) yield tryParse(line.slice(5));
  }
  for (const line of lines(true)) if (line.startsWith("data:")) yield tryParse(line.slice(5));
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

type Row = { id: string; role: "user" | "assistant"; content: string; created_at: string; ask: { options?: unknown } | null; reply_to: string | null; interrupted: boolean; blocks?: unknown };
const optionsOf = (ask: Row["ask"]): { options?: string[] } => (Array.isArray(ask?.options) && ask.options.every((o) => typeof o === "string") ? { options: ask.options as string[] } : {});

type ChangeRow = { id: string; kind: "plan" | "profile"; status: ChangeStatus; summary: string; plan_id: string | null; before: unknown; after: unknown; created_at: string; updated_at: string };

const CHANGE_COLUMNS = "id, kind, status, summary, plan_id, before, after, created_at, updated_at";

const changeFrom = (r: ChangeRow): CoachChange => ({ id: r.id, kind: r.kind, status: r.status, summary: r.summary, planId: r.plan_id, before: r.before, after: r.after, at: r.created_at, updatedAt: r.updated_at });

/** Talk to the coach and manage what it changed. Everything runs as the signed-in lifter. */
export function createCoachClient(backend: CoachBackend | null) {
  const db = backend;

  /** A change as the server has it now: a card can be older, after it was settled on another screen or device. */
  async function latest(b: CoachBackend, id: string): Promise<CoachChange> {
    const { data, error } = await b.from("change_log").select(CHANGE_COLUMNS).eq("id", id).single();
    if (error || !data) throw new Error("change");
    return changeFrom(data as ChangeRow);
  }

  return {
    /**
     * Sends one message and reports events as they stream in. Resolves when the turn ends. Aborting
     * `signal` ends it quietly. `replyTo` quotes an earlier message; `partial` is the coach text the
     * lifter saw before they cut it off and `blocks` what stood under it, so the server can save exactly that. `onAccepted` fires once the
     * server has taken the message (it saves it before it starts the reply).
     */
    async send(
      message: string,
      onEvent: (e: CoachEvent) => void,
      opts: { provider?: string; signal?: AbortSignal; replyTo?: string; partial?: string; blocks?: readonly PlacedBlock[]; onAccepted?: () => void } = {},
    ): Promise<void> {
      // The code tells it apart from a provider that refuses the key.
      const signedOut = { type: "error", status: 401, detail: "not_signed_in" } as const;
      if (!db) return onEvent(signedOut);
      const token = await db.accessToken();
      if (!token) return onEvent(signedOut);
      let res: Response;
      try {
        res = await db.fetch(`${db.url}/functions/v1/coach`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: db.anonKey },
          body: JSON.stringify({ message, provider: opts.provider, replyTo: opts.replyTo, partial: opts.partial, blocks: opts.blocks, day: localDay(new Date()), zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
          signal: opts.signal,
        });
      } catch {
        return opts.signal?.aborted ? undefined : onEvent({ type: "error", status: 0 });
      }
      if (!res.ok || !res.body) {
        let code: string | undefined;
        try {
          code = ((await res.json()) as { error?: string }).error;
        } catch {
          // keep the status
        }
        // Before the reply starts, a 401 is about the session, also from the gateway, which sends no code.
        if (res.status === 401) return onEvent(signedOut);
        return onEvent({ type: "error", status: res.status, detail: code });
      }
      opts.onAccepted?.();
      let ended = false;
      try {
        for await (const ev of sseEvents(res.body as unknown as AsyncIterable<Uint8Array>)) {
          if (!ev || typeof ev !== "object") continue;
          const event = ev as CoachEvent;
          ended ||= event.type === "done" || event.type === "error";
          onEvent(event);
        }
      } catch {
        // Told below, like a stream that just stops.
      }
      // Every turn ends with one of the two; without it the connection was cut.
      if (!ended && !opts.signal?.aborted) onEvent({ type: "error", status: 0, dropped: true });
    },

    /** The saved chat, oldest first. */
    async history(limit = 60): Promise<ChatMessage[]> {
      if (!db) return [];
      // All columns: naming one the database does not have (yet, or any more) would keep the whole chat from loading.
      const { data, error } = await db.from("chat_message").select("*").order("created_at", { ascending: false }).limit(limit);
      if (error) throw new Error("history");
      return (data as Row[]).reverse().map((r) => ({ id: r.id, role: r.role, content: r.role === "assistant" ? plainText(r.content) : r.content, at: r.created_at, ...optionsOf(r.ask), ...(r.reply_to ? { replyTo: r.reply_to } : {}), ...(r.interrupted ? { interrupted: true } : {}), ...withBlocks(readBlocks(r.blocks)) }));
    },

    async clear(): Promise<void> {
      if (!db) return;
      const { error } = await db.from("chat_message").delete().not("id", "is", null);
      if (error) throw new Error("clear");
    },

    /** The most recent changes, open and settled: each stays in the chat where it was made. */
    async changes(): Promise<CoachChange[]> {
      if (!db) return [];
      const { data, error } = await db
        .from("change_log")
        .select(CHANGE_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) throw new Error("changes");
      return (data as ChangeRow[]).map(changeFrom);
    },

    /**
     * A plan's weekly-adjustment rows, any status, newest first: the history that decides whether a
     * week was already proposed and whether a deload is still running. Narrowed by summary prefix
     * because the list above only holds the latest forty.
     */
    async adjustmentLog(planId: string): Promise<CoachChange[]> {
      if (!db) return [];
      const { data, error } = await db
        .from("change_log")
        .select(CHANGE_COLUMNS)
        .eq("kind", "plan")
        .eq("plan_id", planId)
        .or('summary.like."Sets a week,*",summary.like."Deload week,*",summary.like."Deload done*"')
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw new Error("adjustment log");
      return (data as ChangeRow[]).map(changeFrom);
    },

    /** Stores a plan proposal made by the app's own rules (weekly set changes); it is accepted and undone like the coach's. */
    async propose(row: { summary: string; plan_id: string; before: unknown; after: unknown }): Promise<CoachChange | null> {
      if (!db) return null;
      const { data, error } = await db
        .from("change_log")
        .insert({ kind: "plan", status: "proposed", ...row })
        .select(CHANGE_COLUMNS)
        .single();
      if (error || !data) throw new Error("propose");
      return changeFrom(data as ChangeRow);
    },

    async setStatus(id: string, status: ChangeStatus): Promise<void> {
      if (!db) return;
      const { error } = await db.from("change_log").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw new Error("status");
    },

    /**
     * Accepts a proposed plan change or undoes an applied one, on the server's copy of the plan. False
     * when the plan was edited since and so stays as it is; `changeRefusal` has the words for it.
     */
    async settlePlan(change: CoachChange): Promise<boolean> {
      if (!db) return false;
      const accept = change.status === "proposed";
      const now = await latest(db, change.id);
      if (accept === (now.status === "applied")) return true; // settled elsewhere
      if (!(await writePlanChange(db, { ...now, status: change.status }))) return false;
      await this.setStatus(change.id, accept ? "applied" : "undone");
      return true;
    },

    /**
     * Rejects a proposed plan change. One that is in the plan already (accepted on another screen, or an
     * accept that was cut off) is taken out again; false when that was refused and it stays, as applied.
     */
    async rejectPlan(change: CoachChange): Promise<boolean> {
      if (!db) return false;
      const now = await latest(db, change.id);
      if (now.status === "proposed") {
        if (!(await alreadyWritten(db, now))) {
          const { data, error } = await db.from("change_log").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("id", now.id).eq("status", "proposed").select("id");
          if (error || !data.length) throw new Error("status");
          return true;
        }
        // Finish the accept, so it is undone like any other.
        if (!(await this.settlePlan(now))) return false;
      }
      return this.settlePlan({ ...now, status: "applied" });
    },

    /** Takes a rejection back: the proposal waits for an answer again. Nothing happens when it was settled elsewhere since. */
    async reopenPlan(change: CoachChange): Promise<void> {
      if (!db) return;
      const { error } = await db.from("change_log").update({ status: "proposed", updated_at: new Date().toISOString() }).eq("id", change.id).eq("status", "rejected");
      if (error) throw new Error("status");
    },

    /** Puts a profile change back as it was. */
    async undoProfile(change: CoachChange): Promise<void> {
      if (!db) return;
      const { error } = await db.from("profile").update(change.before).not("id", "is", null);
      if (error) throw new Error("undo");
      await this.setStatus(change.id, "undone");
    },
  };
}
