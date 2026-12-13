import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { Handback, TURN_COMPLETED } from "../src/handback.ts";
import { NativeDocument } from "../src/document.ts";
import {
  at, assistant, bashExecution, documentWith, idleRail, idleThoughts, notice, spacer, timed, toolExecution, userMessage,
} from "./fixtures/fake-pi.ts";

const FIRST = at(20, 57, 35);
const WIDTH = 30;

/** A band a test can see: one background opened, and one closed. */
const BG = "\x1b[48;2;40;20;60m";
const BG_OFF = "\x1b[49m";
const band = (text: string): string => `${BG}${text}${BG_OFF}`;

/**
 * A handback that paints, with the answer about the screen held by the test.
 */
function marked(returned = true): { handback: Handback; running: (busy: boolean) => void } {
  let idle = returned;
  return {
    handback: new Handback(() => idle, text => text, band, () => {}),
    running: (busy: boolean): void => { idle = !busy; },
  };
}

function frame(messages: Parameters<typeof documentWith>[0], pane: "chat" | "activity", handback: Handback, width = WIDTH): readonly string[] {
  return new NativeDocument(documentWith(messages), pane, idleThoughts(), idleRail(), handback).render(width);
}

const rows = (rendered: readonly string[], text: string): number[] =>
  rendered.map((row, index) => index).filter(index => stripTerminalSequences(rendered[index]).trim() === text);

describe("whether the agent has handed the screen back", () => {
  test("reads the runtime, so a session opened on finished work is known as such", () => {
    const { handback, running } = marked(true);
    expect(handback.returned, "idle").toBe(true);
    running(true);
    expect(handback.returned, "the agent has the screen").toBe(false);
  });

  test("takes Pi's word for a run that settled, however the runtime answers", () => {
    const handback = new Handback(() => false, text => text, undefined, () => {});
    expect(handback.returned).toBe(false);
    handback.settle(false);
    expect(handback.returned, "the run settled with no work left to run").toBe(true);
  });

  test("claims no completion for a run the user took back", () => {
    const handback = new Handback(() => true, text => text, undefined, () => {});
    handback.settle(true);
    expect(handback.returned, "an aborted run ended without finishing its part").toBe(false);
    handback.resume();
    expect(handback.returned, "the next run is not held guilty for the last one").toBe(true);
  });

  test("forgets the handback when a run begins again", () => {
    const handback = new Handback(() => false, text => text, undefined, () => {});
    handback.settle(false);
    handback.resume();
    expect(handback.returned).toBe(false);
  });

  test("asks for a redraw when the answer changes, and not when it does not", () => {
    let paints = 0;
    const handback = new Handback(() => false, text => text, undefined, () => { paints++; });
    handback.settle(false);
    handback.settle(false);
    expect(paints, "a handback already on screen needs no second frame").toBe(1);
    handback.resume();
    expect(paints, "the agent taking the screen back does").toBe(2);
    handback.resume();
    expect(paints, "and a resume with nothing to forget asks for nothing").toBe(2);
  });
});

describe("the row where the agent ended its part", () => {
  test("stands above the prompt that took the screen back", () => {
    const rendered = frame([userMessage("PROMPT"), timed(assistant("ANSWER"), FIRST), userMessage("NEXT PROMPT")], "chat", marked().handback);
    const marks = rows(rendered, TURN_COMPLETED);
    expect(marks, "one handback for one finished part").toHaveLength(1);
    const prompt = rendered.findIndex(row => stripTerminalSequences(row).includes("NEXT PROMPT"));
    expect(marks[0], "the row stands above the prompt").toBeLessThan(prompt);
  });

  test("says what it marks, plainly", () => {
    const rendered = frame([timed(assistant("ANSWER"), FIRST), userMessage("NEXT PROMPT")], "chat", marked().handback);
    expect(stripTerminalSequences(rendered[rows(rendered, TURN_COMPLETED)[0]]).length, "the row is filled to the column's width").toBe(WIDTH);
    expect(stripTerminalSequences(rendered[rows(rendered, TURN_COMPLETED)[0]]).trim()).toBe(TURN_COMPLETED);
  });

  test("bands the whole row, and leaves the room around it bare", () => {
    const rendered = frame([timed(assistant("ANSWER"), FIRST), userMessage("NEXT PROMPT")], "chat", marked().handback);
    const at = rows(rendered, TURN_COMPLETED)[0];
    const row = rendered[at];
    expect(row.indexOf(BG), "the band opens before the words").toBeLessThan(row.indexOf(TURN_COMPLETED));
    expect(row.lastIndexOf(BG_OFF), "and closes past the space they are padded with").toBeGreaterThan(row.indexOf(TURN_COMPLETED) + TURN_COMPLETED.length);
    expect(rendered[at - 1], "the room above carries no band").not.toContain(BG);
    expect(rendered[at + 1], "and so the room below").not.toContain(BG);
  });

  test("marks both columns, each with its own row", () => {
    const messages = [timed(assistant("ANSWER", "THINKING", true), FIRST), toolExecution("TOOL OUTPUT"), userMessage("NEXT PROMPT")];
    for (const pane of ["chat", "activity"] as const) {
      const rendered = frame(messages, pane, marked().handback);
      expect(rows(rendered, TURN_COMPLETED), `${pane} marks the handback too`).toHaveLength(1);
    }
  });

  test("leaves the prompt that opened the session alone", () => {
    const rendered = frame([userMessage("FIRST PROMPT"), timed(assistant("ANSWER"), FIRST), userMessage("NEXT PROMPT")], "chat", marked(false).handback);
    const marks = rows(rendered, TURN_COMPLETED);
    expect(marks, "one mark, for the part that ended before the second prompt").toHaveLength(1);
    expect(marks[0], "and none above the prompt that opened the session").toBeGreaterThan(
      rendered.findIndex(row => row.includes("FIRST PROMPT")));
  });

  test("marks a handback once, however many prompts arrive", () => {
    const messages = [timed(assistant("ANSWER"), FIRST), userMessage("FIRST PROMPT"), userMessage("SECOND PROMPT")];
    expect(rows(frame(messages, "chat", marked().handback), TURN_COMPLETED), "one part ended, so one row").toHaveLength(1);
  });

  test("marks where the user's own shell command took the screen back", () => {
    const messages = [timed(assistant("ANSWER"), FIRST), bashExecution("SHELL OUTPUT")];
    expect(rows(frame(messages, "chat", marked().handback), TURN_COMPLETED), "the agent's part ended at the shell command").toHaveLength(1);
    expect(rows(frame(messages, "activity", marked().handback), TURN_COMPLETED), "the shell command is no part of the agent's").toEqual([]);
  });

  test("counts neither the room between blocks nor a notice of Pi's as a part", () => {
    const messages = [
      spacer(), notice("TOOL OUTPUT EXPANDED"), spacer(), userMessage("FIRST PROMPT"),
      timed(assistant("ANSWER", "THINKING", true), FIRST), toolExecution("TOOL OUTPUT"), userMessage("NEXT PROMPT"),
    ];
    for (const pane of ["chat", "activity"] as const) {
      expect(rows(frame(messages, pane, marked(false).handback), TURN_COMPLETED), `${pane}: one part ended`).toHaveLength(1);
    }
    const chat = frame(messages, "chat", marked(false).handback);
    expect(rows(chat, TURN_COMPLETED)[0], "and it stands between the two prompts").toBeGreaterThan(
      chat.findIndex(row => row.includes("FIRST PROMPT")));
  });

  test("marks nothing in a column that showed no work of its own", () => {
    const messages = [timed(assistant("ANSWER"), FIRST), userMessage("NEXT PROMPT")];
    expect(rows(frame(messages, "activity", marked().handback), TURN_COMPLETED), "no work, so nothing to close").toEqual([]);
  });

  test("closes the transcript only once the agent has returned to the user", () => {
    const messages = [userMessage("PROMPT"), timed(assistant("ANSWER"), FIRST)];
    const busy = frame(messages, "chat", new Handback(() => false, text => text, undefined, () => {}));
    expect(rows(busy, TURN_COMPLETED), "the agent still holds the screen").toEqual([]);
    expect(rows(frame(messages, "chat", marked().handback), TURN_COMPLETED)).toHaveLength(1);
  });

  test("claims no completion over an aborted run at the end of the transcript", () => {
    const handback = new Handback(() => true, text => text, undefined, () => {});
    handback.settle(true);
    expect(rows(frame([userMessage("PROMPT"), timed(assistant("ANSWER"), FIRST)], "chat", handback), TURN_COMPLETED)).toEqual([]);
  });

  test("stands in the same place on every frame", () => {
    const messages = [timed(assistant("ANSWER"), FIRST), userMessage("NEXT PROMPT")];
    const column = new NativeDocument(documentWith(messages), "chat", idleThoughts(), idleRail(), marked().handback);
    expect(column.render(WIDTH)).toEqual(column.render(WIDTH));
  });
});
