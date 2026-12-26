import { describe, expect, it } from "vitest";
import { bubbleCount, lastReply, local, readOfOpen, snippet, visibleBubbles } from "./turn";

describe("bubbleCount and visibleBubbles", () => {
  it("counts the open bubble and slices what is on screen", () => {
    const raw = "One.\n|||\nTwo st";
    expect(bubbleCount(raw)).toBe(2);
    expect(visibleBubbles(raw, 1)).toEqual(["One."]);
    expect(visibleBubbles(raw, 5)).toEqual(["One.", "Two st"]);
    expect(bubbleCount("")).toBe(0);
  });
});

describe("readOfOpen", () => {
  it("is the open bubble's length once it is on screen, else 0", () => {
    const raw = "One.\n|||\nTwo st";
    expect(readOfOpen({ raw, shown: 2, ended: false, accepted: true, blocks: [] })).toBe(6);
    expect(readOfOpen({ raw, shown: 1, ended: false, accepted: true, blocks: [] })).toBe(0);
  });
});

describe("local", () => {
  it("makes unique local ids and keeps the reply-to", () => {
    const a = local("user", "hi", "x");
    const b = local("assistant", "yo");
    expect(a.id).not.toBe(b.id);
    expect(a.id.startsWith("local-")).toBe(true);
    expect(a.replyTo).toBe("x");
    expect("replyTo" in b).toBe(false);
  });
});

describe("lastReply", () => {
  it("joins the coach messages since the lifter last wrote", () => {
    const m = (role: "user" | "assistant", content: string) => ({ id: content, role, content, at: "" });
    expect(lastReply([m("assistant", "old"), m("user", "q"), m("assistant", "a"), m("assistant", "b")])).toBe("a b");
    expect(lastReply([m("assistant", "x"), m("user", "q")])).toBe("");
  });
});

describe("snippet", () => {
  it("cuts long text at 80 characters", () => {
    expect(snippet("short")).toBe("short");
    expect(snippet("a".repeat(100))).toBe(`${"a".repeat(80)}…`);
  });
});
