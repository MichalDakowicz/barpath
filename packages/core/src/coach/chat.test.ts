import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCoachChat } from "./chat";
import type { PlacedBlock } from "./chatBlocks";
import { chatView, type ChatClient } from "./chatState";
import type { LlmKeyInfo } from "../llm";
import { createProviderChoice } from "./providers";
import { chatRows } from "./thread";
import type { ChatMessage, CoachChange, CoachEvent } from "./client";

interface Call {
  message: string;
  opts: { provider?: string; signal?: AbortSignal; replyTo?: string; partial?: string; blocks?: readonly PlacedBlock[]; onAccepted?: () => void };
  emit: (e: CoachEvent) => void;
  end: () => void;
}

/** A coach client whose streams the test drives by hand. */
function fake(saved: ChatMessage[] = []) {
  const calls: Call[] = [];
  const rows = { saved };
  const client: ChatClient = {
    history: async () => rows.saved,
    changes: async () => [],
    clear: async () => {},
    send: (message, onEvent, opts = {}) =>
      new Promise<void>((resolve) => {
        calls.push({ message, opts, emit: onEvent, end: resolve });
        opts.signal?.addEventListener("abort", () => resolve());
      }),
  };
  return { client, calls, rows };
}

const row = (id: string, role: "user" | "assistant", content: string): ChatMessage => ({ id, role, content, at: "" });
const make = (c: ChatClient) => createCoachChat({ client: c, loadErrorText: "load failed", revealMs: 700, lateReloadMs: 3000 });
const text = (call: Call, delta: string) => call.emit({ type: "text", delta });
/** A provider choice that never changes. */
const still = { choose: () => {}, getState: () => ({ options: [], active: undefined }), subscribe: () => () => undefined };
/** The bubbles of the reply on its way, "..." for the dots. */
const reply = (chat: ReturnType<typeof make>) => chatRows(chat.getState()).flatMap((r) => (r.kind === "live" ? [r.text] : r.kind === "typing" ? ["..."] : []));
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("revealing a reply", () => {
  it("shows bubbles one at a time, with the dots between, and never the marker", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    chat.send("hi");
    await flush();
    expect(reply(chat)).toEqual(["..."]);
    text(calls[0]!, "One.\n|||\nTwo.\n||");
    await flush();
    expect(reply(chat)).toEqual(["One."]);
    await vi.advanceTimersByTimeAsync(700);
    expect(reply(chat)).toEqual(["One.", "Two.", "..."]);
  });

  it("swaps in what the server saved once the whole reply is on screen", async () => {
    const { client, calls, rows } = fake();
    const chat = make(client);
    chat.send("hi");
    text(calls[0]!, "Hello.");
    calls[0]!.end();
    rows.saved = [row("1", "user", "hi"), row("2", "assistant", "Hello.")];
    await vi.advanceTimersByTimeAsync(10);
    expect(chat.getState().live).toBeNull();
    expect(chat.getState().items.map((m) => m.id)).toEqual(["1", "2"]);
    expect(chat.getState().said).toBe("Hello.");
  });
});

describe("interrupting", () => {
  async function streaming(raw: string, accepted = true) {
    const f = fake();
    const chat = make(f.client);
    chat.send("first");
    await flush();
    if (accepted) f.calls[0]!.opts.onAccepted?.();
    text(f.calls[0]!, raw);
    await flush();
    return { ...f, chat };
  }

  it("waits until the server accepted the first message", async () => {
    const { chat, calls } = await streaming("One sentence. And", false);
    chat.send("wait");
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(1);
    expect(chat.getState().pending?.text).toBe("wait");
    calls[0]!.opts.onAccepted?.();
    text(calls[0]!, " now. Next");
    await flush();
    expect(calls).toHaveLength(2);
  });

  it("lets the coach finish its sentence, then sends the new message with the partial", async () => {
    const { chat, calls } = await streaming("Squat is a lift that");
    chat.send("stop");
    await flush();
    expect(calls).toHaveLength(1);
    text(calls[0]!, " you do. More text");
    await flush();
    expect(calls).toHaveLength(2);
    expect(calls[0]!.opts.signal?.aborted).toBe(true);
    expect(calls[1]!.message).toBe("stop");
    expect(calls[1]!.opts.partial).toBe("Squat is a lift that you do.");
    expect(chat.getState().items.map((m) => m.content)).toContain("Squat is a lift that you do.");
    expect(chat.getState().pending).toBeNull();
  });

  // Bug: the lifter writes back, and the picture they are looking at disappears and is never saved.
  it("keeps the pictures under what was seen, and sends them back with it", async () => {
    const { chat, calls } = await streaming("Look. ||| It is up.");
    const [one, two] = [0, 1].map((at) => ({ at, block: { id: `b${at}`, v: 1, component: "x", text: "Bench." } }));
    for (const b of [one!, two!]) calls[0]!.emit({ type: "block", ...b });
    chat.send("nice");
    text(calls[0]!, " More to come");
    await flush();
    expect(calls[1]!.opts).toMatchObject({ partial: "Look.", blocks: [one, two] });
    expect(chat.getState().items.find((m) => m.content === "Look.")?.blocks).toEqual([one!.block]);
  });

  it("does not cut while a tool that saves data runs", async () => {
    const { chat, calls } = await streaming("Done.");
    calls[0]!.emit({ type: "tool", name: "save_note" });
    chat.send("stop");
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    text(calls[0]!, " Next.");
    await flush();
    expect(calls).toHaveLength(2);
  });

  it("queues the message as pending and keeps the reply-to", async () => {
    const { chat, calls } = await streaming("Hi there. More");
    chat.startReply({ id: "m1", role: "assistant", content: "earlier", at: "" });
    chat.send("because");
    expect(chat.getState().pending).toMatchObject({ text: "because", replyTo: "m1" });
    text(calls[0]!, " End. Next");
    await flush();
    expect(calls[1]!.opts.replyTo).toBe("m1");
    expect(chat.getState().replying).toBeNull();
  });
});

describe("failures", () => {
  it("keeps a message the server never took as unsent and retries it", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    chat.send("hello");
    await flush();
    calls[0]!.emit({ type: "error", status: 0 });
    calls[0]!.end();
    await flush();
    const mine = chat.getState().items[0]!;
    expect(mine.unsent).toEqual({ replyTo: undefined });
    expect(chat.getState().error).toBeTruthy();
    expect(chat.getState().live).toBeNull();
    chat.retry(mine.id);
    await flush();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.message).toBe("hello");
    expect(chat.getState().items.filter((m) => m.unsent)).toHaveLength(0);
  });

  it("keeps the bubbles already shown and does not mark an accepted message unsent", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    chat.send("hello");
    await flush();
    calls[0]!.opts.onAccepted?.();
    text(calls[0]!, "Seen.\n|||\nHidden");
    await flush();
    calls[0]!.emit({ type: "error", status: 500 });
    calls[0]!.end();
    await flush();
    const items = chat.getState().items;
    expect(items.map((m) => m.content)).toEqual(["hello", "Seen."]);
    expect(items[0]!.unsent).toBeUndefined();
  });

  it("passes a reply-to with a plain send and not with a tapped answer", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    chat.startReply({ id: "q", role: "assistant", content: "x", at: "" });
    chat.send("answer", false);
    await flush();
    expect(calls[0]!.opts.replyTo).toBeUndefined();
  });
});

describe("opening the chat", () => {
  // Bug: the welcome of a new chat flashes on every open, or stands above "Couldn't load your chat".
  it("calls the chat new only once it has been read", async () => {
    const f = fake();
    const chat = make({ ...f.client, history: vi.fn(f.client.history).mockRejectedValueOnce(new Error("offline")) });
    chat.resume();
    expect(chatView(chat.getState())).toMatchObject({ empty: false, loading: true });
    await flush();
    expect(chatView(chat.getState())).toMatchObject({ empty: false, loading: false });
    chat.recover();
    await flush();
    expect(chatView(chat.getState())).toMatchObject({ empty: true, loading: false });
  });

  // Bug: opened without a connection, the chat stays without its history until the app is started again.
  it("loads by itself once the connection is back, while the screen is open or when it opens again", async () => {
    const f = fake([row("1", "assistant", "old")]);
    const net = { on: false };
    const history = vi.fn(async () => (net.on ? f.rows.saved : Promise.reject(new Error("offline"))));
    const refresh = vi.fn(async () => {});
    const chat = createCoachChat({ client: { ...f.client, history }, loadErrorText: "load failed", providers: { current: () => undefined, keep: () => undefined, others: () => [], ...still, refresh } });
    chat.resume();
    await vi.advanceTimersByTimeAsync(9000);
    expect(chat.getState()).toMatchObject({ error: "load failed", retry: "load" });
    chat.pause();
    history.mockClear();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(history).not.toHaveBeenCalled();
    chat.resume();
    await flush();
    net.on = true;
    await vi.advanceTimersByTimeAsync(4000);
    expect(chat.getState()).toMatchObject({ error: null, retry: null });
    expect(chat.getState().items).toHaveLength(1);
    // Without the keys the switch between providers stays away.
    expect(refresh).toHaveBeenCalledOnce();
  });

  // Bug: the reload after a failed start wipes the message the lifter has just sent.
  it("does not load over a message that is on its way, and brings the history when that one fails", async () => {
    const f = fake([row("1", "assistant", "old")]);
    const history = vi.fn(f.client.history).mockRejectedValueOnce(new Error("offline"));
    const chat = make({ ...f.client, history });
    chat.resume();
    await flush();
    chat.send("hi");
    await vi.advanceTimersByTimeAsync(5000);
    expect(chat.getState().items.map((x) => x.content)).toEqual(["hi"]);
    f.calls[0]!.emit({ type: "error", status: 0 });
    f.calls[0]!.end();
    await vi.advanceTimersByTimeAsync(5000);
    expect(chat.getState().items.map((x) => x.content)).toEqual(["old", "hi"]);
    expect(chat.getState().retry).toBe("send");
  });

  // Bug: the last error stands alone in a chat that was just cleared.
  it("clears the error with the chat", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    chat.send("hi");
    calls[0]!.emit({ type: "error", status: 0 });
    calls[0]!.end();
    await flush();
    await chat.clear();
    expect(chat.getState()).toMatchObject({ items: [], error: null, retry: null });
    expect(chatView(chat.getState()).empty).toBe(true);
  });

  it("looks again after a while when the lifter spoke last", async () => {
    const { client, rows } = fake([row("1", "user", "hi")]);
    const spy = vi.spyOn(client, "history");
    const chat = make(client);
    chat.resume();
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    rows.saved = [row("1", "user", "hi"), row("2", "assistant", "late reply")];
    await vi.advanceTimersByTimeAsync(3000);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(chat.getState().items).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  const plan: CoachChange = { id: "p", kind: "plan", status: "proposed", summary: "New plan: X", planId: null, before: null, after: null, at: "2026-12-20T12:01:00Z", updatedAt: "2026-12-20T12:01:00Z" };
  const saved = (id: string, role: "user" | "assistant", at: string): ChatMessage => ({ id, role, content: id, at });
  const old = [saved("u1", "user", "2026-12-20T10:00:00Z"), saved("a1", "assistant", "2026-12-20T10:00:20Z")];
  const newer = [saved("u2", "user", "2026-12-20T12:00:00Z"), saved("a2", "assistant", "2026-12-20T12:01:10Z")];
  /** A chat that is open while something happens on another device. */
  async function openOn(messages: ChatMessage[]) {
    const f = fake(messages);
    const chat = make(f.client);
    chat.resume();
    await flush();
    return { ...f, chat, order: () => chatRows(chat.getState()).flatMap((r) => (r.kind === "message" ? [r.item.id] : r.kind === "change" ? [r.change.id] : [])) };
  }

  // Bug: a plan made on another device hangs under the last answer this one knows, with replies that suit that answer.
  it("reads new messages with the changes when it comes back and after a decision", async () => {
    for (const look of ["resume", "refresh"] as const) {
      const { chat, client, rows, order } = await openOn(old);
      const known = chat.getState().items[0];
      rows.saved = structuredClone([...old, ...newer]);
      client.changes = async () => [plan];
      void chat[look]();
      await flush();
      expect(order()).toEqual(["u1", "a1", "u2", "a2", "p"]);
      expect(chat.getState().items[0]).toBe(known);
    }
  });

  // Bug: the oldest rows go when newer ones come in from elsewhere, and what the lifter reads jumps away.
  it("keeps the rows above when the server sends only the latest messages", async () => {
    const { chat, rows, order } = await openOn(old);
    rows.saved = [old[1]!, ...newer];
    chat.resume();
    await flush();
    expect(order()).toEqual(["u1", "a1", "u2", "a2"]);
  });

  // Bug: a look at the server wipes the message on its way or a failed one, or shows an error nobody asked for.
  it("leaves the messages alone while one is on its way or failed, and stays quiet when the look fails", async () => {
    const { chat, client, rows, calls } = await openOn(old);
    client.history = async () => Promise.reject(new Error("offline"));
    chat.resume();
    await flush();
    expect(chat.getState()).toMatchObject({ error: null, retry: null });
    client.history = async () => rows.saved;
    chat.send("hi");
    chat.resume();
    await flush();
    expect(chat.getState().items.map((m) => m.content)).toEqual(["u1", "a1", "hi"]);
    calls[0]!.emit({ type: "error", status: 0 });
    calls[0]!.end();
    await flush();
    void chat.refresh();
    await flush();
    expect(chat.getState().items.map((m) => m.content)).toEqual(["u1", "a1", "hi"]);
  });

  // Bug: a chat that was just cleared comes back, because it was still being read.
  it("does not bring back a cleared chat", async () => {
    const { chat, client } = await openOn(old);
    let answer = (_: ChatMessage[]) => {};
    client.history = () => new Promise((resolve) => (answer = resolve));
    chat.resume();
    await chat.clear();
    answer(old);
    await flush();
    expect(chat.getState().items).toEqual([]);
  });

  // Bug: a chat left open without a connection asks every 4 s all night.
  it("asks for the chat less and less often without a connection", async () => {
    const f = fake();
    const history = vi.fn(async () => Promise.reject(new Error("offline")));
    const chat = make({ ...f.client, history });
    chat.resume();
    await vi.advanceTimersByTimeAsync(28_000);
    expect(history).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(history.mock.calls.length).toBeLessThanOrEqual(25);
    history.mockClear();
    chat.resume();
    await vi.advanceTimersByTimeAsync(4000);
    expect(history).toHaveBeenCalledTimes(2);
  });

  // Bug: a change accepted on Today still shows as open on Coach until the app restarts.
  it("looks at the changes again each time", async () => {
    const { client } = fake();
    const chat = make(client);
    chat.resume();
    await flush();
    const change = { id: "c" } as CoachChange;
    client.changes = async () => [change];
    chat.resume();
    await flush();
    expect(chat.getState().changes).toEqual([change]);
  });

  // Bug: a slow look that started before the lifter accepted a card puts its buttons back.
  it("lets a later look at the changes win over an earlier, slower one", async () => {
    const { client } = fake();
    const chat = make(client);
    const answers: ((c: CoachChange[]) => void)[] = [];
    client.changes = () => new Promise((resolve) => answers.push(resolve));
    void chat.refresh();
    void chat.refresh();
    answers[1]!([{ id: "c", status: "applied" } as CoachChange]);
    await flush();
    answers[0]!([{ id: "c", status: "proposed" } as CoachChange]);
    await flush();
    expect(chat.getState().changes.map((c) => c.status)).toEqual(["applied"]);
  });

  it("keeps a turn going with no subscriber and stops everything on dispose", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    const off = chat.subscribe(() => {});
    chat.send("hi");
    off();
    text(calls[0]!, "Still here.");
    await flush();
    expect(reply(chat)[0]).toBe("Still here.");
    chat.dispose();
    expect(calls[0]!.opts.signal?.aborted).toBe(true);
  });
});

describe("who answers", () => {
  const picker = () => {
    const pick = { now: "gemini" };
    return { pick, providers: { current: () => pick.now, keep: (id: string | undefined) => id, others: () => ["Claude"], refresh: async () => {}, ...still } };
  };
  const chatWith = (c: ChatClient, providers: ReturnType<typeof picker>["providers"]) => createCoachChat({ client: c, loadErrorText: "x", providers });

  it("sends a queued message to the provider picked when it was pressed, not the one picked while it waited", async () => {
    const { client, calls } = fake();
    const { pick, providers } = picker();
    const chat = chatWith(client, providers);
    chat.send("first");
    await flush();
    pick.now = "anthropic";
    chat.send("second");
    pick.now = "groq";
    calls[0]!.opts.onAccepted?.();
    text(calls[0]!, "Done. ");
    calls[0]!.end();
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.map((c) => c.opts.provider)).toEqual(["gemini", "anthropic"]);
  });

  // Bug: the chat forgets who was asked and sends a Claude user to a Change model button Claude does not have.
  it("offers another model for a used-up quota, except to Claude", async () => {
    const { client, calls } = fake();
    const { pick, providers } = picker();
    const chat = chatWith(client, providers);
    const fail = async (n: number, message: string) => {
      chat.send(message);
      await flush();
      calls[n]!.emit({ type: "error", status: 429, detail: "Rate limit reached: 50,000 tokens per minute" });
      calls[n]!.end();
      await flush();
      return chat.getState().error;
    };
    pick.now = "groq";
    expect(await fail(0, "one")).toMatch(/quota is used up.*Change model.*can answer too/);
    pick.now = "anthropic";
    expect(await fail(1, "two")).not.toMatch(/Change model/);
  });

  /** The real choice between the keys in `box`, Gemini chosen. */
  function connected(...ids: string[]) {
    const keyOf = (provider: string, i: number): LlmKeyInfo => ({ provider, base_url: "", model: "m", key_last4: "0000", updated_at: new Date(i).toISOString() });
    const box = { keys: ids.map(keyOf) };
    const store = new Map([["barpath.coach.provider.u", "gemini"]]);
    const make = () => createProviderChoice({ list: async () => box.keys, userId: "u", storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) } });
    return { box, make, providers: make(), only: (...left: string[]) => (box.keys = left.map(keyOf)) };
  }
  /** A message Gemini did not answer; `left` are the keys still there by then. */
  async function refused(detail: string, status: number, ids: string[], left = ids) {
    const f = fake();
    const c = connected(...ids);
    await c.providers.refresh();
    const chat = createCoachChat({ client: f.client, loadErrorText: "x", providers: c.providers });
    chat.send("hi");
    await flush();
    c.only(...left);
    f.calls[0]!.emit({ type: "error", status, detail });
    f.calls[0]!.end();
    return { ...f, ...c, chat };
  }

  // Bug: "Connect your own AI key first" to a lifter who has another one, and Retry asks for the gone key again.
  it("says that the asked provider's key is gone, and Retry goes to the one that is left", async () => {
    const { chat, calls } = await refused("no_key", 409, ["gemini", "anthropic"], ["anthropic"]);
    await flush();
    expect(chat.getState()).toMatchObject({ error: null, notice: "Your Gemini key is no longer saved. Claude answers now.", retry: "send" });
    chat.recover();
    await flush();
    expect(calls[1]!.opts.provider).toBe("anthropic");
    expect(chat.getState().notice).toBeNull();
  });

  // Bug: the switch jumps to another provider without a word, or says so again on every start of the app.
  it("says once who answers when the chosen key was removed", async () => {
    const c = connected("gemini", "anthropic");
    const open = async () => {
      const providers = c.make();
      const chat = createCoachChat({ client: fake().client, loadErrorText: "x", providers });
      await providers.refresh();
      return chat.getState().notice;
    };
    expect(await open()).toBeNull();
    c.only("anthropic");
    expect(await open()).toBe("Your Gemini key is no longer saved. Claude answers now.");
    expect(await open()).toBeNull();
  });

  // Bug: "Gemini refused your key" stays although Claude answers now, and Retry is gone with it.
  it("drops a provider's error when another one is chosen, and keeps Retry", async () => {
    const { chat, providers } = await refused("API key not valid", 400, ["gemini", "anthropic"]);
    await flush();
    expect(chat.getState().error).toMatch(/^Gemini refused your key.*Claude can answer too/);
    providers.choose("anthropic");
    expect(chat.getState()).toMatchObject({ error: null, notice: "Claude answers now.", retry: "send" });
  });

  // Bug: "Claude or OpenRouter can answer too" after their keys are gone.
  it("offers only who is still connected", async () => {
    const { chat, providers, only } = await refused("API key not valid", 400, ["gemini", "anthropic", "openrouter"]);
    await flush();
    only("gemini", "openrouter");
    await providers.refresh();
    expect(chat.getState().error).toMatch(/key\. Check it on Profile → Coach\. OpenRouter can answer too/);
    only();
    await providers.refresh();
    expect(chat.getState()).toMatchObject({ error: null, notice: "Your Gemini key is no longer saved. Connect one on Profile → Coach." });
  });

  it("retries with the provider that is on now, after saying who else could answer", async () => {
    const { client, calls } = fake();
    const { pick, providers } = picker();
    const chat = chatWith(client, providers);
    chat.send("hi");
    await flush();
    calls[0]!.emit({ type: "error", status: 402, detail: "monthly_limit" });
    calls[0]!.end();
    await flush();
    expect(chat.getState().error).toContain("Claude can answer too: switch below and press Retry.");
    pick.now = "anthropic";
    chat.retry(chat.getState().items.at(-1)!.id);
    await flush();
    expect(calls[1]!.opts.provider).toBe("anthropic");
  });
});

describe("an answer whose connection is gone", () => {
  const talk = async (provider: string, spoken = "On it.") => {
    const f = fake();
    const chat = createCoachChat({ client: f.client, loadErrorText: "load failed", lookMs: 4000, providers: { current: () => provider, keep: () => provider, others: () => [], refresh: async () => {}, ...still } });
    chat.resume();
    await flush();
    chat.send("new plan");
    await flush();
    f.rows.saved = [{ ...row("u", "user", "new plan"), at: new Date().toISOString() }];
    f.calls[0]!.opts.onAccepted?.();
    if (spoken) text(f.calls[0]!, spoken);
    await flush();
    const drop = async () => {
      f.calls[0]!.emit({ type: "error", status: 0, dropped: true });
      f.calls[0]!.end();
      await flush();
    };
    return { ...f, chat, drop, shown: () => chat.getState().items.map((m) => m.content) };
  };
  const answer = [row("a", "assistant", "On it."), row("b", "assistant", "Here it is.")];

  // Bug: the drop shows Retry, and the resend stops the plan the server is still paid to make.
  it("offers no resend while the server works on, and shows the answer once, without a double", async () => {
    const { chat, rows, drop, shown } = await talk("anthropic");
    await drop();
    expect(chat.getState()).toMatchObject({ waiting: true, error: null, retry: null });
    await vi.advanceTimersByTimeAsync(9000);
    expect(shown()).toEqual(["new plan", "On it."]);
    rows.saved = [...rows.saved, ...answer];
    await vi.advanceTimersByTimeAsync(4000);
    expect(shown()).toEqual(["new plan", "On it.", "Here it is."]);
    expect(chat.getState()).toMatchObject({ waiting: false, said: "On it. Here it is." });
  });

  // Bug: other providers stop with the connection, so the chat promises an answer that never comes.
  it("stays an error with Retry for a provider that stops at a drop", async () => {
    const { chat, drop, calls } = await talk("gemini");
    await drop();
    expect(chat.getState()).toMatchObject({ waiting: false, retry: "send" });
    chat.recover();
    await flush();
    expect(calls[1]!.message).toBe("new plan");
    expect(chat.getState().items.map((m) => m.content)).toEqual(["new plan"]);
  });

  // Bug: the server itself reports a failure with status 0; waiting for it would last 5 minutes for nothing.
  it("does not wait after an error the server reported", async () => {
    const { chat, calls } = await talk("anthropic");
    calls[0]!.emit({ type: "error", status: 0 });
    calls[0]!.end();
    await flush();
    expect(chat.getState()).toMatchObject({ waiting: false, retry: "send" });
  });

  // Bug: the phone slept, the stream is dead without an error, and the dots go on for ever.
  it("finds the answer after coming back to a stream that went silent, and only looks while on screen", async () => {
    const { chat, client, rows, shown } = await talk("anthropic");
    chat.resume();
    await vi.advanceTimersByTimeAsync(9000);
    const looks = vi.spyOn(client, "history");
    chat.pause();
    rows.saved = [...rows.saved, ...answer];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(looks).not.toHaveBeenCalled();
    chat.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(shown()).toEqual(["new plan", "On it.", "Here it is."]);
    expect(chat.getState().live).toBeNull();
  });

  it("waits again after a page reload, and gives up with a way to send again", async () => {
    const { client, calls } = fake([{ ...row("u", "user", "new plan"), at: new Date().toISOString() }]);
    const chat = createCoachChat({ client, loadErrorText: "x", providers: { current: () => "anthropic", keep: (x) => x, others: () => [], refresh: async () => {}, ...still } });
    chat.resume();
    await flush();
    expect(chat.getState().waiting).toBe(true);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(chat.getState()).toMatchObject({ waiting: true, error: null });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(chat.getState()).toMatchObject({ waiting: false, retry: "send" });
    expect(chat.getState().error).toMatch(/No answer came/);
    chat.recover();
    await flush();
    expect(calls[0]!.message).toBe("new plan");
  });

  /** The chat of a device that comes to a message without an answer. `who` is chosen here, `keys` are connected. */
  function arrive(who: string | undefined, keys: string[], saved: ChatMessage[], storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void }) {
    const f = fake(saved);
    const connected = { now: keys, who };
    const providers = { ...still, current: () => connected.who, keep: (x: string | undefined) => x, others: () => [], refresh: async () => {}, getState: () => ({ options: connected.now.map((id) => ({ id, label: id })), active: connected.who }) };
    const chat = createCoachChat({ client: f.client, loadErrorText: "x", providers, storage });
    chat.resume();
    return { ...f, chat, connected };
  }
  const asked = (): ChatMessage => ({ ...row("u", "user", "new plan"), at: new Date().toISOString() });

  // Bug: Retry after 3 s on a phone set to Gemini stops the plan that Claude is still paid to write on the computer.
  it("says nothing and offers no Retry while Claude can still be at it for another device", async () => {
    for (const [who, keys] of [["gemini", ["gemini", "anthropic"]], [undefined, []], ["gemini", []]] as const) {
      const { chat, rows } = arrive(who, [...keys], [asked()]);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(chat.getState()).toMatchObject({ waiting: false, error: null, retry: null });
      rows.saved = [...rows.saved, ...answer];
      await vi.advanceTimersByTimeAsync(4000);
      expect(chat.getState().items).toHaveLength(3);
      chat.dispose();
    }
    const { chat } = arrive("gemini", ["gemini", "anthropic"], [asked()]);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(chat.getState()).toMatchObject({ waiting: false, retry: "send" });
  });

  // Bug: the keys are slow, so a drop shows Retry although Claude is the one who was asked.
  it("does not offer Retry at a drop before it is known who answers", async () => {
    const { chat, calls, rows, connected } = arrive(undefined, [], []);
    await flush();
    chat.send("new plan");
    await flush();
    rows.saved = [asked()];
    calls[0]!.opts.onAccepted?.();
    calls[0]!.emit({ type: "error", status: 0, dropped: true });
    calls[0]!.end();
    await flush();
    expect(chat.getState()).toMatchObject({ waiting: true, retry: null });
    connected.now = ["gemini"];
    connected.who = "gemini";
    await vi.advanceTimersByTimeAsync(4000);
    expect(chat.getState()).toMatchObject({ waiting: false, retry: "send" });
  });

  // Bug: a lifter without Claude waits 5 minutes for a Retry after a reload, although their providers stop with it.
  it("offers Retry soon when nobody connected works on without a connection", async () => {
    const { chat } = arrive("gemini", ["gemini", "groq"], [asked()]);
    await vi.advanceTimersByTimeAsync(4000);
    expect(chat.getState()).toMatchObject({ waiting: false, retry: "send" });
  });

  // Bug: after an answer that failed, a reload says "Still working" for minutes and Clear is off.
  it("knows a failed message again after a restart, but not the same words sent once more elsewhere", async () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const first = arrive("anthropic", ["anthropic"], [], storage);
    await flush();
    first.chat.send("new plan");
    await flush();
    first.rows.saved = [asked()];
    first.calls[0]!.opts.onAccepted?.();
    first.calls[0]!.emit({ type: "error", status: 529 });
    first.calls[0]!.end();
    await flush();
    const again = arrive("anthropic", ["anthropic"], [asked()], storage);
    await flush();
    expect(again.chat.getState()).toMatchObject({ waiting: false, retry: "send" });
    const resent = arrive("anthropic", ["anthropic"], [asked(), { ...asked(), id: "u2" }], storage);
    await flush();
    expect(resent.chat.getState()).toMatchObject({ waiting: true, retry: null });
  });

  // Bug: what the lifter read of the first answer disappears when they write on during the wait.
  it("keeps what was seen as a cut-off reply when the lifter writes on", async () => {
    const { chat, calls, drop } = await talk("anthropic");
    await drop();
    chat.send("make it 3 days");
    await flush();
    expect(calls[1]!.opts.partial).toBe("On it.");
    expect(chat.getState().items.map((m) => [m.content, !!m.interrupted])).toEqual([["new plan", false], ["On it.", true], ["make it 3 days", false]]);
  });
});
