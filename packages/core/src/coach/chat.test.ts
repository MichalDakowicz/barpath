import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCoachChat } from "./chat";
import { chatView, type ChatClient } from "./chatState";
import type { ChatMessage, CoachChange, CoachEvent } from "./client";

interface Call {
  message: string;
  opts: { provider?: string; signal?: AbortSignal; replyTo?: string; partial?: string; onAccepted?: () => void };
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
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("revealing a reply", () => {
  it("shows bubbles one at a time, with the dots between, and never the marker", async () => {
    const { client, calls } = fake();
    const chat = make(client);
    chat.send("hi");
    await flush();
    expect(chatView(chat.getState())).toMatchObject({ bubbles: [], typing: true, busy: true });
    text(calls[0]!, "One.\n|||\nTwo.\n||");
    await flush();
    expect(chatView(chat.getState()).bubbles).toEqual(["One."]);
    await vi.advanceTimersByTimeAsync(700);
    expect(chatView(chat.getState()).bubbles).toEqual(["One.", "Two."]);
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

  it("loads once, and looks again after a while when the lifter spoke last", async () => {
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
    chat.resume();
    await vi.advanceTimersByTimeAsync(5000);
    expect(spy).toHaveBeenCalledTimes(2);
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
    void chat.refreshChanges();
    void chat.refreshChanges();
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
    expect(chatView(chat.getState()).bubbles).toEqual(["Still here."]);
    chat.dispose();
    expect(calls[0]!.opts.signal?.aborted).toBe(true);
  });
});

describe("who answers", () => {
  const picker = () => {
    const pick = { now: "gemini" };
    return { pick, providers: { current: () => pick.now, keep: (id: string | undefined) => id, others: () => ["Claude"], refresh: async () => {} } };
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

  // Bug: "Connect your own AI key first" to a lifter who has another one, and Retry asks for the gone key again.
  it("says that the asked provider's key is gone, and Retry goes to the one that is left", async () => {
    const { client, calls } = fake();
    const { pick, providers } = picker();
    const refresh = vi.fn(async () => void (pick.now = "gemini"));
    pick.now = "anthropic";
    const chat = chatWith(client, { ...providers, refresh });
    chat.send("hi");
    await flush();
    calls[0]!.emit({ type: "error", status: 409, detail: "no_key" });
    calls[0]!.end();
    expect(chat.getState().error).toMatch(/Your Claude key is no longer saved\. Connect it again/);
    await flush();
    expect(refresh).toHaveBeenCalledOnce();
    expect(chat.getState().error).toMatch(/Your Claude key is no longer saved\. Gemini answers now: press Retry/);
    chat.retry(chat.getState().items.at(-1)!.id);
    await flush();
    expect(calls[1]!.opts.provider).toBe("gemini");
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
    const chat = createCoachChat({ client: f.client, loadErrorText: "load failed", lookMs: 4000, providers: { current: () => provider, keep: () => provider, others: () => [], refresh: async () => {} } });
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
    const chat = createCoachChat({ client, loadErrorText: "x", providers: { current: () => "anthropic", keep: (x) => x, others: () => [], refresh: async () => {} } });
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
