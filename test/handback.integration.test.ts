import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { assistantMessage, text, toolCall } from "pi-coding-agent-test";
import { beforeAll, expect, test } from "vitest";
import { TURN_COMPLETED } from "../src/handback.ts";
import { columnOf } from "./fixtures/content.ts";
import { type HandbackProbe } from "./fixtures/handback-probe.ts";
import { fixture, settledFrame, source } from "./fixtures/run-pi.ts";
import { dividerColumn } from "./fixtures/frames.ts";

const WIDTH = 120;
const artifact = path.resolve("tmp/handback-probe.json");
/** A background opened, and any reset that closes it: `49` for the band's own, `0` for a row reset. */
const BG_ON = /\x1b\[48(;[25](;[0-9;]+)?)?m/;
const BG_OFF = /\x1b\[(49|0)m/;

let probe: HandbackProbe = { frame: [], idle: false, copied: "" };
let divider = 0;

/** One column of one row, as drawn and as read. */
interface Region {
  side: "left" | "right";
  raw: string;
  bare: string;
}

/**
 * The two columns of a frame row.
 *
 * The rule between them is split on rather than measured, because a styled row
 * has no fixed relation between a visible column and a character offset. A row
 * holding nothing but a rail row cannot hold a box rule beside it, so the first
 * split is the panel divider.
 */
function regions(line: string): Region[] {
  const bare = stripTerminalSequences(line);
  const raw = line.split("│");
  const plain = bare.split("│");
  return [0, 1].map(index => ({
    side: index === 0 ? "left" as const : "right" as const,
    raw: raw[index] ?? "",
    bare: plain[index] ?? "",
  }));
}

/** Every column showing the row where the agent ended its part. */
const marks = (frame: string[]): Region[] =>
  frame.flatMap(line => regions(line).filter(region => region.bare.trim() === TURN_COMPLETED));

beforeAll(async () => {
  const frame = await settledFrame({
    name: "handback",
    extensions: [source(), fixture("handback-probe.ts")],
    prompt: "HANDBACK USER PROMPT",
    width: WIDTH,
    environment: { STEREO_VIEW_HANDBACK_FILE: artifact },
    conversation: [
      assistantMessage([text("HANDBACK ANSWER"), toolCall({
        id: "handback-bash", name: "bash", arguments: { command: "echo HANDBACK TOOL MARKER" },
      })], { stopReason: "toolUse" }),
      assistantMessage([text("HANDBACK FINAL")]),
    ],
  });
  probe = JSON.parse(await readFile(artifact, "utf8")) as HandbackProbe;
  divider = dividerColumn(probe.frame);
  expect(frame.length, "Pi should have settled with a screen to read").toBeGreaterThan(0);
  await rm(artifact, { force: true });
}, 180_000);

test("the split is showing, with the agent's work on the right", () => {
  expect(divider, "the columns need a divider to aim at").toBeGreaterThan(0);
  expect(columnOf(probe.frame, "HANDBACK TOOL MARKER", divider)).toBe("right");
});

test("the runtime answers that the agent is idle once the run settled", () => {
  expect(probe.idle, "the split asks the runtime rather than guessing, so a session opened on finished work reads the same").toBe(true);
});

test("both columns carry the row where the agent ended its part", () => {
  const shown = marks(probe.frame);
  for (const side of ["left", "right"] as const) {
    const columns = shown.filter(mark => mark.side === side);
    expect(columns.length, `${side} should mark the handback once`).toBe(1);
  }
});

test("the band stops at the divider", () => {
  for (const { raw, bare } of marks(probe.frame)) {
    const at = raw.indexOf(TURN_COMPLETED);
    expect(at, "the words should be drawn").toBeGreaterThan(-1);
    const opened = raw.search(BG_ON);
    expect(opened, "the band opens before the words").toBeGreaterThanOrEqual(0);
    expect(opened, "and opens in this column, not the other").toBeLessThan(at);
    expect(BG_OFF.test(raw.slice(at)), "a reset follows, so it cannot run past the column").toBe(true);
    expect(bare.trim(), "the row holds nothing but the mark").toBe(TURN_COMPLETED);
    expect(bare.slice(bare.indexOf(TURN_COMPLETED) + TURN_COMPLETED.length).trim(), "and the band runs over blank space to the column's edge").toBe("");
  }
});

test("the room above and below the row carries no band", () => {
  for (const side of ["left", "right"] as const) {
    const index = probe.frame.findIndex(line => regions(line).some(r => r.side === side && r.bare.trim() === TURN_COMPLETED));
    expect(index, `${side} should mark the handback`).toBeGreaterThan(0);
    for (const neighbour of [probe.frame[index - 1], probe.frame[index + 1]]) {
      const region = regions(neighbour).find(column => column.side === side);
      expect(region?.bare.trim(), "the room is left blank").toBe("");
      expect(BG_ON.test(region?.raw.slice(0, region.raw.indexOf("│") + 1) ?? BG_ON.source), "and carries no band of its own").toBe(false);
    }
  }
});

test("selecting the row copies its words and nothing else", () => {
  expect(probe.copied, "a drag across the mark should have selected it").toContain(TURN_COMPLETED);
  expect(stripTerminalSequences(probe.copied), "and what reached the clipboard was plain").toBe(probe.copied);
});
