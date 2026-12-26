import { describe, expect, it } from "vitest";
import { interruptCut, interruptedReply, splitBubbles, streamBubbles } from "./bubbles";
import { INTERRUPTED_TAG, modelHistory, withQuote } from "./history";

describe("splitBubbles", () => {
  it("splits on a marker line, trims and drops empties", () => {
    expect(splitBubbles("Hey.\n|||\n  Second one \n  |||  \n\n|||\nThird\nline")).toEqual(["Hey.", "Second one", "Third\nline"]);
    expect(splitBubbles("")).toEqual([]);
    expect(splitBubbles("|||\n|||")).toEqual([]);
  });
  it("splits on an inline marker too, with any spacing", () => {
    expect(splitBubbles("a ||| b|||c\n||| d")).toEqual(["a", "b", "c", "d"]);
    expect(splitBubbles("a||||b")).toEqual(["a", "b"]);
  });
  // Bugs: "**102.5 kg**" and "## Squat" stand in the chat as typed; or taking the marks out eats a sum or a list.
  it("takes Markdown's marks out and leaves sums and lists", () => {
    expect(splitBubbles("## Squat\n**102.5 kg**, __3 x 6__.\n|||\n# Then rest")).toEqual(["Squat\n102.5 kg, 3 x 6.", "Then rest"]);
    for (const kept of ["3*5 at 100", "3 ** 2 is 9", "3**2", "* bench\n* squat", "#1 lift", "snake_case"]) expect(splitBubbles(kept)).toEqual([kept]);
    expect(modelHistory([{ role: "assistant", content: "**Yes.**", interrupted: false }, { role: "user", content: "**why**?", interrupted: false }]).map((m) => m.content)).toEqual(["Yes.", "**why**?"]);
  });
  it("drops a stray interrupted tag", () => expect(splitBubbles("Bench.\n[interrupted by the lifter]\n|||\nNext")).toEqual(["Bench.", "Next"]));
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
    expect(streamBubbles("One. |")).toEqual({ done: [], open: "One." });
    expect(streamBubbles("One.\n|||\n|")).toEqual({ done: ["One."], open: "" });
  });
  it("splits inline and malformed markers, and a closed bubble never re-merges", () => {
    expect(streamBubbles("One. ||| Two ||| Thr")).toEqual({ done: ["One.", "Two"], open: "Thr" });
    expect(streamBubbles("One. |||| Two")).toEqual({ done: ["One."], open: "Two" });
    expect(streamBubbles("One. ||| ||| Two")).toEqual({ done: ["One."], open: "Two" });
    // The bubble reads the same while its marker arrives: "One." open, then done.
    expect(streamBubbles("One. ||").open).toBe("One.");
    expect(streamBubbles("One. |||").done).toEqual(["One."]);
  });
  it("hides a stray interrupted tag", () => expect(streamBubbles("Hi [interrupted by the lifter]")).toEqual({ done: [], open: "Hi" }));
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
  it("counts a sentence that ends at what was seen as finished", () => {
    expect(interruptCut("Hello. World", 6)).toBe("Hello.");
    expect(interruptCut('Say "go." Then', 8)).toBe('Say "go."');
    expect(interruptCut("Done.", 5)).toBe("Done.");
    expect(interruptCut("Done.", 2)).toBeNull();
    expect(interruptCut("Hello. World", 7)).toBeNull();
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
  it("does not cut while a tool that saves data runs", () => {
    expect(interruptedReply("One.\n|||\n", 1, 0, true)).toBeNull();
    expect(interruptedReply("", 0, 0, true)).toBeNull();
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

describe("modelHistory with pictures", () => {
  // Bugs: the coach does not know what it showed and shows it again; or it gets the old numbers and repeats them; or
  // it copies the tag into its own text.
  it("says in a few words what was shown, for the model only", () => {
    const block = { id: "b", v: 1, component: "bar_load", text: "Bench press: 100 kg.", name: "Bench press", weight: 100, sets: 1, reps: 5, perSide: [25, 15], exact: true };
    const [said] = modelHistory([{ role: "assistant", content: "Go.", blocks: [block] }, { role: "assistant", content: "Warm up.", blocks: null }]);
    expect(said!.content).toBe("Go.\n[shown: Bench press on the bar]\n|||\nWarm up.");
    expect(splitBubbles(said!.content)).toEqual(["Go.", "Warm up."]);
  });
});

describe("withQuote", () => {
  it("adds the quoted message for the model, from the right side, only when there is one", () => {
    expect(withQuote("why?", { role: "assistant", content: "Add 2.5 kg" })).toBe('(replying to your earlier message: "Add 2.5 kg")\nwhy?');
    expect(withQuote("ok", { role: "user", content: "Too heavy?" })).toBe('(replying to my earlier message: "Too heavy?")\nok');
    expect(withQuote("why?", null)).toBe("why?");
  });
});
