import { Container, type Component } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { NativeDocument } from "../src/document.ts";
import { Handback, TURN_COMPLETED } from "../src/handback.ts";
import {
  BashExecutionComponent, ToolExecutionComponent, assistant, at, block, documentWith, idleHandback, idleRail, idleThoughts, marker, notice,
  spacer, timed, toolExecution, userMessage,
} from "./fixtures/fake-pi.ts";

function render(messages: Component[], pane: "chat" | "activity", width = 40): string {
  return rows(messages, pane, width).join("\n");
}

/** The rows one column draws, with a handback the test may choose. */
function rows(messages: Component[], pane: "chat" | "activity", width = 40, handback = idleHandback()): readonly string[] {
  return new NativeDocument(documentWith(messages), pane, idleThoughts(), idleRail(), handback).render(width);
}

/** A row the reader sees as room: nothing on it. */
const blank = (line: string): boolean => line.trim() === "";

/** The row carrying a marker; a marker off the column is a failure, not a miss. */
function rowOf(lines: readonly string[], needle: string): number {
  const at = lines.findIndex(line => line.includes(needle));
  expect(at, `${needle} should be on screen`).toBeGreaterThanOrEqual(0);
  return at;
}

/** How many rows of room stand directly above a row. */
function roomAbove(lines: readonly string[], index: number): number {
  let room = 0;
  while (index - room - 1 >= 0 && blank(lines[index - room - 1])) room++;
  return room;
}

/** Where two rows of room stand side by side. */
const doubled = (lines: readonly string[]): number[] =>
  lines.map((line, index) => (index && blank(line) && blank(lines[index - 1]) ? index : -1)).filter(index => index >= 0);

/** A handback claiming the run settled, so the end of a column is marked. */
const returned = (): Handback => new Handback(() => true, text => text, undefined, () => {});

const user = userMessage("USER MARKER");
const tool = toolExecution("TOOL MARKER");
const mix = () => assistant("ANSWER MARKER", "THINKING MARKER");

describe("pane routing", () => {
	test("projects a long run of tool blocks with linear metadata reads", () => {
		const work = Array.from({ length: 150 }, (_, index) => toolExecution(`WORK ${index}`));
		const source = documentWith([timed(assistant("ANSWER"), at(9, 0, 0)), ...work]);
		let namesRead = 0;
		for (const component of work) {
			Object.defineProperty(component, "constructor", { get: () => { namesRead++; return ToolExecutionComponent; } });
		}
		const frame = new NativeDocument(source, "activity", idleThoughts(), idleRail(), idleHandback()).render(40).join("\n");
		expect(frame).toContain("WORK 149");
		expect(namesRead).toBeLessThan(work.length * 10);
	});

  test("conversation shows the user message and the assistant prose", () => {
    const chat = render([user, mix(), tool], "chat");
    expect(chat).toContain("USER MARKER");
    expect(chat).toContain("ANSWER MARKER");
  });

  test("conversation hides thinking and tool output", () => {
    const chat = render([user, mix(), tool], "chat");
    expect(chat).not.toContain("THINKING MARKER");
    expect(chat).not.toContain("TOOL MARKER");
  });

  test("activity shows thinking and tool output and hides the conversation", () => {
    const activity = render([user, mix(), tool], "activity");
    expect(activity).toContain("THINKING MARKER");
    expect(activity).toContain("TOOL MARKER");
    expect(activity).not.toContain("USER MARKER");
    expect(activity).not.toContain("ANSWER MARKER");
  });

  test("an assistant with no prose of its own leaves the conversation empty", () => {
    expect(render([assistant("", "THINKING ONLY")], "chat").trim()).toBe("");
    expect(render([assistant("", "THINKING ONLY")], "activity")).toContain("THINKING ONLY");
  });

  test("a component this build has no rule for stays visible in activity", () => {
    const future = block(BashExecutionComponent, "FUTURE MARKER");
    expect(render([future], "activity")).toContain("FUTURE MARKER");
    expect(render([future], "chat")).not.toContain("FUTURE MARKER");
  });

  test("Pi's own opening block stays with the conversation", () => {
    const source = documentWith([user]);
    (source.children[0] as Container).addChild(marker("HEADER MARKER"));
    expect(new NativeDocument(source, "chat", idleThoughts(), idleRail(), idleHandback()).render(40).join("\n")).toContain("HEADER MARKER");
    expect(new NativeDocument(source, "activity", idleThoughts(), idleRail(), idleHandback()).render(40).join("\n")).not.toContain("HEADER MARKER");
  });
});

describe("room between blocks", () => {
  /** Pi's own list around a state notice: room, notice, room. */
  const aroundNotice = (): Component[] =>
    [spacer(), notice("NOTICE MARKER"), spacer(), userMessage("USER MARKER"), spacer(), toolExecution("TOOL MARKER"), spacer()];

  test("a block drawn in the other column leaves no room behind", () => {
    const chat = rows(aroundNotice(), "chat");
    // The notice and the tool block both stand in Activity, so the two runs of room
    // around them are one row each here, and none trails the column.
    expect(doubled(chat)).toEqual([]);
    expect(blank(chat.at(-1)!), "a column must not trail room").toBe(false);
  });

  test("a notice keeps room only where this column shows both blocks it separates", () => {
    const activity = rows(aroundNotice(), "activity");
    const noticeAt = rowOf(activity, "NOTICE MARKER");
    expect(noticeAt, "the notice leads the column, so its room above is spent").toBe(0);
    expect(roomAbove(activity, rowOf(activity, "TOOL MARKER")), "room between the notice and the tool block is kept once").toBe(1);
    expect(blank(activity.at(-1)!), "a column must not trail room").toBe(false);
    expect(doubled(activity)).toEqual([]);
  });

  test("room is kept between two blocks the column shows", () => {
    const chat = rows([userMessage("USER MARKER"), spacer(), userMessage("SECOND USER MARKER")], "chat");
    expect(roomAbove(chat, rowOf(chat, "SECOND USER MARKER")), "one row of room separates them").toBe(1);
  });

  test("a column never leads with room", () => {
    const chat = rows([spacer(), toolExecution("TOOL MARKER")], "chat");
    expect(chat.length, "the column has nothing of its own to show").toBe(0);
  });

  test("a mark row closes the gap, so the room above it is spent", () => {
    const chat = rows([timed(assistant("ANSWER MARKER"), at(9, 0, 0)), spacer(), userMessage("USER MARKER")], "chat", 40, returned());
    const mark = rowOf(chat, TURN_COMPLETED);
    expect(roomAbove(chat, mark), "the mark keeps room of its own, and no more").toBe(1);
    expect(blank(chat[mark - 2]), "the answer stands above that room").toBe(false);
    expect(chat.slice(mark).flatMap(line => (blank(line) ? [1] : [])).length).toBeLessThanOrEqual(2);
  });

  test("a clock row closes the gap above an answer", () => {
    const chat = rows([spacer(), timed(assistant("ANSWER MARKER"), at(9, 0, 0))], "chat");
    expect(roomAbove(chat, rowOf(chat, "09:00:00")), "the clock keeps room of its own, and no more").toBe(1);
  });

  test("a shell run beside the conversation takes no room into the other column", () => {
    const bash = block(BashExecutionComponent, "BASH MARKER");
    const chat = rows([spacer(), bash, spacer(), userMessage("USER MARKER")], "chat");
    expect(chat.join("\n")).not.toContain("BASH MARKER");
    expect(doubled(chat), "the shell block's room is Activity's and the mark's").toEqual([]);
  });
});
