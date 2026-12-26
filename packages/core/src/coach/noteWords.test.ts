import { describe, expect, it } from "vitest";
import { findWords } from "./noteWords";

const said = ["I can’t do 102.5 kg\nyet, it is my “bad” shoulder.", "My knee clicks a bit when I squat, no pain"];

describe("findWords", () => {
  // Bug: "My knee clicks a bit" was saved as "Left knee clicks sometimes".
  it("refuses a word the lifter did not write, left out or put in another order", () => {
    for (const made of ["Left knee clicks sometimes", "My left knee clicks a bit", "My knee clicks when I squat", "clicks a bit my knee", ""]) expect(findWords(made, said)).toBeNull();
  });
  // Bug: a true quote is refused, or saved with the model's own quote marks, because it typed them, the case or the spaces another way.
  it("finds the words whatever the spacing, case and quote marks, and returns the lifter's", () => {
    expect(findWords("\"my KNEE  clicks a bit.\"", said)).toBe("My knee clicks a bit");
    expect(findWords("i can't do 102.5 kg yet, it is my 'bad' shoulder", said)).toBe("I can’t do 102.5 kg yet, it is my “bad” shoulder");
  });
  // Bug: a piece of a word or number passes for the lifter's: "pain" out of "painless", 102 kg out of 102.5.
  it("matches whole words and numbers only", () => {
    expect(["I can’t do 102", "5 kg yet", "no pai", "nee clicks"].map((w) => findWords(w, said))).toEqual([null, null, null, null]);
  });
});
