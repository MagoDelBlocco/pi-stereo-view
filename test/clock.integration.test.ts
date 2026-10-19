import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { assistantMessage, text, toolCall } from "pi-coding-agent-test";
import { beforeAll, expect, test } from "vitest";
import { format } from "../src/clock.ts";
import { columnOf, sideOf, type Side } from "./fixtures/content.ts";
import { type ClockProbe, MARKERS } from "./fixtures/clock-probe.ts";
import { fixture, settledFrame, source } from "./fixtures/run-pi.ts";
import { dividerColumn } from "./fixtures/frames.ts";

const WIDTH = 120;
const CLOCK = /^(\d\d:){2}\d\d$/;
const NO_TIME = "--:--:--";
/** The same moment, located wherever it sits in a row holding both columns. */
const DIGITS = /(\d\d:){2}\d\d/;
/** A background opened, and any reset that closes it: `49` for the band's own, `0` for a row reset. */
const BG_ON = /\x1b\[48(;[25](;[0-9;]+)?)?m/;
const BG_OFF = /\x1b\[(49|0)m/;
const artifact = path.resolve("tmp/clock-probe.json");

let probe: ClockProbe = { frame: [], truth: {} };
let frame: string[] = [];
let divider = 0;

const rowsOf = (side: Side): string[] => sideOf(frame, divider, side);

/** The clock rows one column shows, top to bottom. */
function clocks(side: Side): string[] {
  return rowsOf(side).map(row => row.trim()).filter(row => CLOCK.test(row) || row === NO_TIME);
}

/** The clock printed above a row, which is the moment that row's block carries. */
function clockAbove(row: number, side: Side): string | undefined {
  const rows = rowsOf(side);
  for (let at = row - 1; at >= 0; at--) {
    const text = rows[at]?.trim();
    if (text && CLOCK.test(text)) return text;
  }
  return undefined;
}

beforeAll(async () => {
  frame = await settledFrame({
    name: "clock",
    extensions: [source(), fixture("clock-probe.ts")],
    prompt: "CLOCK USER PROMPT",
    width: WIDTH,
    environment: { STEREO_VIEW_CLOCK_FILE: artifact },
    conversation: [
      assistantMessage([text(MARKERS[0]), toolCall({
        id: "clock-bash", name: "bash", arguments: { command: "echo CLOCK TOOL MARKER; sleep 1.2" },
      })], { stopReason: "toolUse" }),
      assistantMessage([text(MARKERS[1])]),
    ],
  });
  probe = JSON.parse(await readFile(artifact, "utf8")) as ClockProbe;
  divider = dividerColumn(frame);
  await rm(artifact, { force: true });
}, 180_000);

test("the split is showing, with the agent's work on the right", () => {
  expect(divider, "the columns need a divider to aim at").toBeGreaterThan(0);
  expect(columnOf(frame, "CLOCK TOOL MARKER", divider)).toBe("right");
});

test("both columns are timed, and neither admits a gap", () => {
  for (const side of ["left", "right"] as const) {
    const shown = clocks(side);
    expect(shown.length, `${side} should be timed`).toBeGreaterThan(0);
    expect(shown, `${side} should not print ${NO_TIME}`).not.toContain(NO_TIME);
  }
});

test("each answer is timed by the moment its own message carries", () => {
  const read = Object.keys(probe.truth);
  expect(read, "the session should hold each answer's moment").toEqual(MARKERS);
  const wanted = MARKERS.map(marker => format(probe.truth[marker]));
  expect(wanted[1], "the fixture must place the two answers in different seconds").not.toBe(wanted[0]);
  for (const [index, marker] of MARKERS.entries()) {
    const row = frame.findIndex(line => line.includes(marker));
    expect(row, `${marker} should be on screen`).toBeGreaterThan(-1);
    const side: Side = frame[row].indexOf(marker) > divider ? "right" : "left";
    expect(clockAbove(row, side), `${marker} should carry its own moment`).toBe(wanted[index]);
  }
});

test("neither column hedges a moment", () => {
  const hedged = frame.map(row => row.trim()).filter(row => /~(\d\d:){2}\d\d/.test(row));
  expect(hedged, "a clock either carries the transcript's moment or says it has none").toEqual([]);
});

test("each column prints a moment once", () => {
  for (const side of ["left", "right"] as const) {
    const shown = clocks(side);
    expect(shown.filter((row, index) => index > 0 && row === shown[index - 1]), `${side} repeats a moment`).toEqual([]);
  }
});

test("every moment is painted on a band that ends at its own column", () => {
  const bare = frame.map(line => stripTerminalSequences(line));
  const found = bare
    .map((line, index) => ({ line, raw: frame[index], index, side: CLOCK.test(line.slice(0, divider).trim()) ? "left" as const : undefined }))
    .filter(row => row.side !== undefined);
  expect(found.length, "the Conversation column should show a moment").toBeGreaterThan(0);
  for (const { line, raw, index } of found) {
    const at = line.search(DIGITS);
    const digits = raw.search(DIGITS);
    expect(digits, "the clock should be drawn").toBeGreaterThan(-1);
    const opened = raw.search(BG_ON);
    expect(opened, "a band should be painted on the row").toBeGreaterThanOrEqual(0);
    expect(opened, "the band opens before the clock").toBeLessThan(digits);
    expect(BG_OFF.test(raw.slice(digits)), "and closes, so it cannot run into the other column").toBe(true);
    expect(line.slice(at + "00:00:00".length, divider), "the band runs to the column's edge over blank space").toMatch(/^ *$/);
    const below = frame[index + 1] ?? "";
    expect(bare[index + 1]?.slice(0, divider).trim(), "the moment keeps a blank row beneath it").toBe("");
    const edge = below.indexOf("│");
    expect(edge >= 0 && BG_ON.test(below.slice(0, edge)), "and that row carries no band of its own").toBe(false);
  }
});
