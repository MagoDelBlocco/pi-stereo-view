import { describe, expect, test } from "vitest";
import type { ColumnHandle } from "../src/columns.ts";
import type { Pane } from "../src/document.ts";
import { FitPolicy } from "../src/measurement.ts";
import { Panes } from "../src/panes.ts";

/** A column that records whether it holds the keyboard. */
class FakeColumn implements ColumnHandle {
  claimed = false;
  markPrimary(claim: boolean): void { this.claimed = claim; }
}

const split = (): Panes => new Panes({ shown: true, chatWidth: 71 } as FitPolicy);

/** Both columns, registered as the layout registers them. */
function mounted(): { panes: Panes; chat: FakeColumn; activity: FakeColumn } {
  const panes = split();
  const chat = new FakeColumn();
  const activity = new FakeColumn();
  panes.add("chat", chat);
  panes.add("activity", activity);
  return { panes, chat, activity };
}

describe("the keyboard belongs to one column", () => {
  test("Conversation holds it at first", () => {
    const { panes, chat, activity } = mounted();
    expect(panes.pane).toBe("chat");
    expect([chat.claimed, activity.claimed]).toEqual([true, false]);
  });

  test("a press in Activity moves it, and Conversation releases it", () => {
    const { panes, chat, activity } = mounted();
    panes.press("activity");
    expect(panes.pane).toBe("activity");
    expect([chat.claimed, activity.claimed]).toEqual([false, true]);
  });

  test("a press in Conversation moves it back", () => {
    const { panes, chat, activity } = mounted();
    panes.press("activity");
    panes.press("chat");
    expect([chat.claimed, activity.claimed]).toEqual([true, false]);
  });

  test("only one column ever holds it", () => {
    const { panes, chat, activity } = mounted();
    const presses: Pane[] = ["activity", "chat", "activity", "activity"];
    for (const pane of presses) panes.press(pane);
    expect([chat.claimed, activity.claimed]).toEqual([false, true]);
  });

  test("reset returns it to Conversation", () => {
    const { panes, chat, activity } = mounted();
    panes.press("activity");
    panes.reset();
    expect(panes.pane).toBe("chat");
    expect([chat.claimed, activity.claimed]).toEqual([true, false]);
  });
});

describe("the keyboard while the split is not showing", () => {
  test("Conversation keeps it, so Pi's own transcript is scrolled", () => {
    const panes = new Panes({ shown: false, chatWidth: 71 } as FitPolicy);
    const chat = new FakeColumn();
    const activity = new FakeColumn();
    panes.add("chat", chat);
    panes.add("activity", activity);
    panes.press("activity");
    expect(panes.pane).toBe("chat");
  });
});
