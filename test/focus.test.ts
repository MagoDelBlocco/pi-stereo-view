import { describe, expect, test } from "vitest";
import type { Pane } from "../src/document.ts";
import { FocusTracker } from "../src/focus.ts";
import type { FitPolicy } from "../src/measurement.ts";

/** A measured pass: whether the split shows, and how wide Conversation is. */
const pass = (shown: boolean): FitPolicy => ({ shown, chatWidth: 71 }) as FitPolicy;

const inSplit = (): FocusTracker => new FocusTracker(pass(true));

describe("focus follows the pointer", () => {
  test("starts in Conversation", () => {
    expect(inSplit().pane).toBe("chat");
  });

  test("a press in Activity claims it", () => {
    const tracker = inSplit();
    tracker.press("activity");
    expect(tracker.pane).toBe("activity");
  });

  test("a press in Conversation takes it back", () => {
    const tracker = inSplit();
    tracker.press("activity");
    tracker.press("chat");
    expect(tracker.pane).toBe("chat");
  });

  test("the last press wins", () => {
    const presses: Pane[] = ["activity", "activity", "chat", "activity"];
    const tracker = inSplit();
    for (const pane of presses) tracker.press(pane);
    expect(tracker.pane).toBe("activity");
  });

  test("without a split, paging belongs to the conversation", () => {
    const combined = new FocusTracker(pass(false));
    combined.press("activity");
    expect(combined.pane).toBe("chat");
  });

  test("reset returns to Conversation", () => {
    const tracker = inSplit();
    tracker.press("activity");
    tracker.reset();
    expect(tracker.pane).toBe("chat");
  });
});
