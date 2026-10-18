import { assistantMessage, text, toolCall } from "pi-coding-agent-test";
import { expect, test } from "vitest";
import { MIN_ACTIVITY, MIN_CHAT } from "../src/columns.ts";
import { markerColumn } from "./fixtures/content.ts";
import { dividerColumn, longestRule } from "./fixtures/frames.ts";
import { settledFrame, source } from "./fixtures/run-pi.ts";

const WIDTH = 120;
const HEIGHT = 45;
const EXPECTED_DIVIDER = Math.round((WIDTH - 1) * 0.6);

/** One column short of what the fit policy will split at, however that moves. */
const TOO_NARROW = MIN_CHAT + MIN_ACTIVITY;

const scripted = [
  assistantMessage([text("SPLIT ANSWER"), toolCall({
    id: "split-bash", name: "bash", arguments: { command: "echo SPLIT TOOL MARKER" },
  })], { stopReason: "toolUse" }),
  assistantMessage([text("SPLIT FINAL")]),
];

/** Runs the scripted turn at a given width and returns the settled frame. */
const run = (name: string, width = WIDTH): Promise<string[]> =>
  settledFrame({ name, extensions: [source()], conversation: scripted, prompt: "SPLIT USER", width });

/** Column of a marker that must be on screen; absence fails here, not sideways. */
function where(frame: string[], marker: string): number {
  const column = markerColumn(frame, marker);
  expect(column, `${marker} should be on screen`).toBeGreaterThanOrEqual(0);
  return column;
}

test("places the conversation left of the divider and the agent's work right of it", async () => {
  const frame = await run("split-columns");
  const divider = dividerColumn(frame);
  expect(divider, "the panels need a vertical divider").toBeGreaterThan(0);
  expect(Math.abs(divider - EXPECTED_DIVIDER), "Conversation should take 60% of the width").toBeLessThanOrEqual(3);
  expect(where(frame, "SPLIT USER"), "user message belongs to Conversation").toBeLessThan(divider);
  expect(where(frame, "SPLIT ANSWER"), "assistant text belongs to Conversation").toBeLessThan(divider);
  expect(where(frame, "SPLIT FINAL"), "the closing reply belongs to Conversation").toBeLessThan(divider);
  expect(where(frame, "SPLIT TOOL MARKER"), "tool output belongs to Activity").toBeGreaterThan(divider);
}, 120_000);

test("keeps the input dock full width below both panels and reports no warning", async () => {
  const frame = await run("split-dock");
  expect(longestRule(frame), "the input dock must span the terminal").toBeGreaterThanOrEqual(WIDTH - 1);
  expect(frame.join("\n")).not.toMatch(/pi-stereo-view.*(not supported|could not)/);
}, 120_000);

test("shows Pi's own combined history when the terminal is too narrow to split", async () => {
  const frame = await run("split-narrow", TOO_NARROW);
  expect(dividerColumn(frame), "a narrow terminal must not be split").toBe(-1);
  expect(where(frame, "SPLIT TOOL MARKER"), "the work must still be visible").toBeLessThan(TOO_NARROW);
  expect(where(frame, "SPLIT ANSWER"), "and the prose with it").toBeLessThan(TOO_NARROW);
}, 120_000);
