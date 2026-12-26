import { describe, expect, it } from "vitest";
import { coachNoteViews, createCoachNotes } from "./coachNotes";

const n = (id: string, note: string, day: string) => ({ id, note, created_at: `2026-${day}T12:00:00.000000+00:00` });
const KNEE = "Stop sign (2026-11-01): knee locks";
const cleared = n("c", "Cleared (2026-11-20): doctor said yes", "11-20");
const knee = n("s1", KNEE, "11-01");
const likes = n("l", "Likes to stop at eight", "11-10");

describe("coachNoteViews", () => {
  // Bug: the same stop sign reported again after a clearance reads as cleared, or the cleared one as open.
  it("marks only the stop signs since the last clearance", () => {
    const again = n("s2", KNEE, "12-01");
    expect(coachNoteViews([again, cleared, likes, knee]).map((v) => [v.id, v.open])).toEqual([["s2", true], ["c", false], ["l", false], ["s1", false]]);
  });

  // Bug: deleting "Cleared" blocks the coach's plans again, and the list neither warned nor shows why.
  it("warns that deleting a clearance brings its stop sign back, then shows it open", () => {
    const [c, , s] = coachNoteViews([cleared, likes, knee]);
    expect(c!.deleteText).toContain(KNEE);
    expect(c!.deleteText).toContain("makes no plans");
    expect(s!.deleteText).toBe("It can't be undone.");
    expect(coachNoteViews([likes, knee]).map((v) => v.open)).toEqual([false, true]);
  });

  // Bug: warning about a stop sign that an older clearance still covers.
  it("stays quiet when another clearance still holds", () => {
    const views = coachNoteViews([n("c2", "Cleared (2026-11-25): checked again", "11-25"), cleared, knee]);
    expect(views.map((v) => v.deleteText)).toEqual(Array(3).fill("It can't be undone."));
  });

  // Bug: promising plans again while a second stop sign still blocks them.
  it("says whether deleting a stop sign lifts the block", () => {
    const chest = n("s2", "Stop sign (2026-12-01): tight chest", "12-01");
    expect(coachNoteViews([knee])[0]!.deleteText).toContain("can make plans for you again");
    expect(coachNoteViews([chest, knee])[0]!.deleteText).toContain("still makes no plans");
  });
});

describe("createCoachNotes", () => {
  // Bug: Supabase returns errors instead of throwing, so offline would read as "nothing yet" or as deleted.
  it("throws when the server cannot be reached", async () => {
    const result = Promise.resolve({ data: null, error: new Error("Failed to fetch") });
    const api = createCoachNotes({ from: () => ({ select: () => ({ order: () => result }), delete: () => ({ eq: () => result }) }) });
    await expect(api.list()).rejects.toThrow("Failed to fetch");
    await expect(api.remove("c")).rejects.toThrow("Failed to fetch");
  });
});
