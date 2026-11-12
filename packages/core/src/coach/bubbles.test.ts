import { describe, expect, it } from "vitest";
import { interruptCut, interruptedReply, splitBubbles, streamBubbles } from "./bubbles";
import { INTERRUPTED_TAG, modelHistory, withQuote } from "./history";

describe("splitBubbles", () => {
  it("splits on a marker line, trims and drops empties", () => {
    expect(splitBubbles("Hey.\n|||\n  Second one \n  |||  \n\n|||\nThird\nline")).toEqual(["Hey.", "Second one", "Third\nline"]);
    expect(splitBubbles("")).toEqual([]);
    expect(splitBubbles("|||\n|||")).toEqual([]);
  });
  it("leaves a marker inside a line alone", () => expect(splitBubbles("a ||| b")).toEqual(["a ||| b"]));
});

describe("streamBubbles", () => {
  it("keeps the last bubble open", () => {
    expect(streamBubbles("One.\n|||\nTwo st")).toEqual({ done: ["One."], open: "Two st" });
    expect(streamBubbles("One.")).toEqual({ done: [], open: "One." });
    expect(streamBubbles("")).toEqual({ done: [], open: "" });
  });
  it("is empty right after a marker", () => {
    expect(streamBubbles("One.\n|||\n")).toEqual({ done: ["One."], open: "" });
    expect(streamBubbles("One.\n|||")).toEqual({ done: ["One."], open: "" });
  });
  it("never shows a half-arrived marker", () => {
    expect(streamBubbles("One.\n|")).toEqual({ done: [], open: "One." });
    expect(streamBubbles("One.\n||")).toEqual({ done: [], open: "One." });
    expect(streamBubbles("One.\n|||\n|")).toEqual({ done: ["One."], open: "" });
  });
  it("matches the finished split once complete", () => {
    const text = "a\n|||\nb\n|||\nc";
    const { done, open } = streamBubbles(text);
    expect([...done, open]).toEqual(splitBubbles(text));
  });
});

describe("interruptCut", () => {
  it("finishes the sentence the lifter interrupted", () => {
    expect(interruptCut("Bench is fine. Squat is next, but wait for it.", 5)).toBe("Bench is fine.");
    expect(interruptCut("Bench is fine. Squat is next, but wait", 16)).toBeNull();
    expect(interruptCut("Is it 3.5 kg? Yes. Next", 3)).toBe("Is it 3.5 kg?");
  });
  it("waits while the sentence runs, then cuts at the cap", () => {
    expect(interruptCut("No end yet", 0)).toBeNull();
    const long = "word ".repeat(80);
    const cut = interruptCut(long, 10, 200)!;
    expect(cut.length).toBeLessThanOrEqual(210);
    expect(cut.length).toBeGreaterThan(150);
    expect(cut.endsWith("word")).toBe(true);
  });
});

describe("interruptedReply", () => {
  it("cuts at once when waiting for a bubble or when the shown one is finished", () => {
    expect(interruptedReply("", 0, 0)).toBe("");
    expect(interruptedReply("One.\n|||\n", 1, 0)).toBe("One.");
    expect(interruptedReply("One.\n|||\nTwo", 1, 0)).toBe("One.");
    expect(interruptedReply("One.\n|||\nTwo", 2, 0)).toBeNull();
  });
  it("cuts the open bubble at its sentence end", () => {
    expect(interruptedReply("One.\n|||\nTwo is long. And more", 2, 2)).toBe("One.\n|||\nTwo is long.");
    expect(interruptedReply("Hold on", 1, 3)).toBeNull();
  });
});

describe("modelHistory", () => {
  it("rejoins consecutive coach bubbles and tags an interrupted message", () => {
    const out = modelHistory([
      { role: "user", content: "hi" },
      { role: "assistant", content: "Hey." },
      { role: "assistant", content: "Ready?", interrupted: true },
      { role: "user", content: "wait" },
      { role: "assistant", content: "Sure." },
    ]);
    expect(out).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: `Hey.\n|||\nReady?\n${INTERRUPTED_TAG}` },
      { role: "user", content: "wait" },
      { role: "assistant", content: "Sure." },
    ]);
  });
});

describe("withQuote", () => {
  it("adds the quoted message for the model only when there is one", () => {
    expect(withQuote("why?", "Add 2.5 kg")).toBe('(replying to your earlier message: "Add 2.5 kg")\nwhy?');
    expect(withQuote("why?", null)).toBe("why?");
  });
});
