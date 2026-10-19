import { Container, stripTerminalSequences, type Component } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { NO_TIME, Rail, format, stampLabel } from "../src/clock.ts";
import { NativeDocument } from "../src/document.ts";
import {
  at, assistant, bashExecution, documentWith, idleHandback, idleRail, idleThoughts, marker, timed, toolExecution, userMessage,
} from "./fixtures/fake-pi.ts";

const FIRST = at(20, 57, 35);
const LATER = at(21, 2, 10);

/** A band a test can see: one background opened, and one closed. */
const BG = "\x1b[48;2;40;20;60m";
const BG_OFF = "\x1b[49m";
const band = (text: string): string => `${BG}${text}${BG_OFF}`;

function frame(messages: Component[], pane: "chat" | "activity", width = 40): string {
  return new NativeDocument(documentWith(messages), pane, idleThoughts(), idleRail(), idleHandback()).render(width).join("\n");
}

/** The clock rows of a rendered column, top to bottom. */
function clocks(rendered: string): string[] {
  return rendered.split("\n").map(line => line.trim()).filter(line => /^(\d\d:){2}\d\d$|^--:--:--$/.test(line));
}

describe("a moment on the rail", () => {
  test("reads as a local wall clock, to the second", () => {
    expect(format(FIRST)).toBe("20:57:35");
    expect(format(at(9, 5, 3))).toBe("09:05:03");
  });

  test("admits not knowing one, and otherwise speaks plainly", () => {
    expect(stampLabel({ kind: "stated", at: FIRST })).toBe("20:57:35");
    expect(stampLabel({ kind: "unknown" })).toBe(NO_TIME);
  });

  test("is drawn once, however many blocks share it", () => {
    const rail = new Rail(text => text);
    rail.begin();
    expect(rail.line({ kind: "stated", at: FIRST })).toBeDefined();
    expect(rail.line({ kind: "stated", at: FIRST }), "the same moment is not repeated").toBeUndefined();
    expect(rail.line({ kind: "stated", at: LATER })).toBeDefined();
  });

  test("is drawn once when two moments fall in the same second", () => {
    const rail = new Rail(text => text);
    rail.begin();
    expect(rail.line({ kind: "stated", at: FIRST })).toBeDefined();
    expect(rail.line({ kind: "stated", at: FIRST + 700 }), "a reader cannot tell the two apart").toBeUndefined();
  });

  test("admits not knowing once, then asks again in the next column", () => {
    const rail = new Rail(text => text);
    rail.begin();
    expect(rail.line({ kind: "unknown" })).toBeDefined();
    expect(rail.line({ kind: "unknown" })).toBeUndefined();
    rail.begin();
    expect(rail.line({ kind: "unknown" })).toBeDefined();
  });

  test("takes up a changed theme without being told", () => {
    let theme = "first";
    const rail = new Rail(text => `${theme}|${text}`);
    rail.begin();
    const line = rail.line({ kind: "stated", at: FIRST });
    expect(line?.render(20)[1]).toContain("first|20:57:35");
    theme = "second";
    expect(line?.render(20)[1], "the row reads the theme when it paints").toContain("second|20:57:35");
  });

  test("bands the whole row, not only the clock written on it", () => {
    const rail = new Rail(text => text, band);
    rail.begin();
    const row = rail.line({ kind: "stated", at: FIRST })?.render(24)[1] ?? "";
    expect(stripTerminalSequences(row).trim(), "the clock still reads as a clock").toBe("20:57:35");
    expect(stripTerminalSequences(row).length, "the row is filled to the column's width").toBe(24);
    expect(row.indexOf(BG), "the band opens before the clock").toBeLessThan(row.indexOf("20:57:35"));
    expect(row.lastIndexOf(BG_OFF), "and closes past the space the clock is padded with")
      .toBeGreaterThan(row.indexOf("20:57:35") + "20:57:35".length);
  });

  test("leaves the room around a moment unbanded", () => {
    const rail = new Rail(text => text, band);
    rail.begin();
    const lines = rail.line({ kind: "stated", at: FIRST })?.render(24) ?? [];
    expect(stripTerminalSequences(lines[1] ?? "").trim(), "the clock holds the middle row").toBe("20:57:35");
    expect(lines[0], "the room above is room of its own, not the end of a band").toBe("");
    expect(lines[lines.length - 1], "and the room below is room of its own too").toBe("");
  });

  test("takes up a changed band without being told", () => {
    let tint = "first";
    const rail = new Rail(text => text, text => `${tint}|${text}`);
    rail.begin();
    const line = rail.line({ kind: "stated", at: FIRST });
    expect(line?.render(20)[1]).toContain("first| 20:57:35");
    tint = "second";
    expect(line?.render(20)[1], "a band that changed on its own still repaints").toContain("second| 20:57:35");
  });

  test("bands nothing when no band was asked for", () => {
    const rail = new Rail(text => text);
    rail.begin();
    const row = rail.line({ kind: "stated", at: FIRST })?.render(24)[1] ?? "";
    expect(row, "an unbanded row is the row it always was").toBe(` 20:57:35${" ".repeat(24 - 9)}`);
  });
});

describe("the Conversation column", () => {
  test("times an answer by the moment its message carries", () => {
    expect(clocks(frame([timed(assistant("ANSWER"), FIRST)], "chat"))).toEqual(["20:57:35"]);
  });

  test("leaves a prompt unmarked, its answer carrying the moment", () => {
    const shown = clocks(frame([userMessage("PROMPT"), timed(assistant("ANSWER"), FIRST)], "chat"));
    expect(shown, "one moment covers the turn").toEqual(["20:57:35"]);
    expect(frame([userMessage("PROMPT"), timed(assistant("ANSWER"), FIRST)], "chat")).toContain("PROMPT");
  });

  test("gives each turn its own moment", () => {
    const shown = clocks(frame([
      userMessage("FIRST"), timed(assistant("ONE"), FIRST),
      userMessage("SECOND"), timed(assistant("TWO"), LATER),
    ], "chat"));
    expect(shown).toEqual(["20:57:35", "21:02:10"]);
  });

  test("says nothing is known when no message is timed", () => {
    expect(clocks(frame([userMessage("PROMPT"), assistant("ANSWER")], "chat"))).toEqual([NO_TIME]);
  });

  test("opens each moment with room of its own", () => {
    const lines = frame([userMessage("PROMPT"), timed(assistant("ANSWER"), FIRST)], "chat").split("\n");
    const at = lines.findIndex(line => line.trim() === "20:57:35");
    expect(at, "the moment should be on screen").toBeGreaterThan(0);
    expect(lines[at - 1].trim(), "and stand clear of what came before").toBe("");
    expect(lines[at + 1].trim(), "and of what comes after").toBe("");
  });

  test("shows no clock above its opening block", () => {
    const source = documentWith([timed(assistant("ANSWER"), FIRST)]);
    (source.children[0] as Container).addChild(marker("OPENING BLOCK"));
    const shown = clocks(new NativeDocument(source, "chat", idleThoughts(), idleRail(), idleHandback()).render(40).join("\n"));
    expect(shown).toEqual(["20:57:35"]);
  });

  test("bands its moment across the whole column", () => {
    const column = new NativeDocument(
      documentWith([timed(assistant("ANSWER"), FIRST)]), "chat", idleThoughts(), new Rail(text => text, band), idleHandback(),
    );
    const rows = column.render(30);
    const at = rows.findIndex(line => line.includes("20:57:35"));
    expect(at, "the column should show its moment").toBeGreaterThan(-1);
    expect(stripTerminalSequences(rows[at]).length, "the band runs the column's full width").toBe(30);
    expect(stripTerminalSequences(rows[at]).trim(), "and hides nothing of the clock").toBe("20:57:35");
    expect(rows[at + 1] ?? "", "the room below the band stays bare").not.toContain(BG);
  });
});

describe("the Activity column", () => {
  test("times work by the message that asked for it", () => {
    const asked = timed(assistant("ANSWER", "THINKING", true), FIRST);
    expect(clocks(frame([asked, toolExecution("TOOL OUTPUT")], "activity"))).toEqual(["20:57:35"]);
  });

  test("prints one moment for a message and all the work it asked for", () => {
    const asked = timed(assistant("ANSWER", "THINKING", true), FIRST);
    expect(clocks(frame([asked, toolExecution("FIRST TOOL"), toolExecution("SECOND TOOL")], "activity"))).toHaveLength(1);
  });

  test("leaves a block before any message undated rather than guessing", () => {
    const asked = timed(assistant("ANSWER", "THINKING"), FIRST);
    const shown = clocks(frame([bashExecution("SHELL OUTPUT"), asked], "activity"));
    expect(shown, "the stray block takes no row; the message carries its own").toEqual(["20:57:35"]);
    expect(frame([bashExecution("SHELL OUTPUT"), asked], "activity")).toContain("SHELL OUTPUT");
  });

  test("prints no clock at all when nothing nearby is timed", () => {
    expect(clocks(frame([bashExecution("SHELL OUTPUT")], "activity"))).toEqual([]);
  });

  test("keeps the same moments on every frame", () => {
    const column = new NativeDocument(
      documentWith([timed(assistant("ANSWER", "THINKING", true), FIRST), toolExecution("TOOL")]),
      "activity", idleThoughts(), idleRail(), idleHandback(),
    );
    expect(column.render(40).join("\n")).toBe(column.render(40).join("\n"));
  });
});
