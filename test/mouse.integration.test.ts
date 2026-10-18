import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { assistantMessage, PiIntegrationTest, text, toolCall } from "pi-coding-agent-test";
import { afterAll, beforeAll, expect, test } from "vitest";
import { sideOf } from "./fixtures/content.ts";
import { dividerColumn, historyRows } from "./fixtures/frames.ts";
import type { MouseProbe } from "./fixtures/mouse-probe.ts";

const WIDTH = 120;
const HEIGHT = 40;

/** Enough prose to scroll, with the marker on its last row so it stays on screen. */
const longProse = (): string => {
  const lines = Array.from({ length: 40 }, (_value, index) => `- MOUSE LINE ${String(index).padStart(2, "0")}`);
  return [...lines, "MOUSE ANSWER"].join("\n");
};

const scratch: string[] = [];
let probe: MouseProbe | undefined;
let divider = 0;

function observed(): MouseProbe {
  if (!probe) throw new Error("the mouse probe did not run");
  return probe;
}

/** One side of the divider, over the rows the panels occupy. */
const side = (frame: string[], left: boolean): string[] => sideOf(frame, divider, left ? "left" : "right");

beforeAll(async () => {
  await mkdir(path.resolve("tmp"), { recursive: true });
  const cwd = await mkdtemp(path.resolve("tmp/mouse-"));
  const agent = await mkdtemp(path.resolve("tmp/mouse-agent-"));
  const artifact = path.resolve("tmp/mouse-probe.json");
  scratch.push(cwd, agent, artifact);
  const run = await new PiIntegrationTest({
    testName: "mouse", artifactsDir: path.resolve("tmp/test-runs"), cwd,
    piCommand: path.resolve("test/fixtures/pi-host.sh"), isolateUserResources: false,
    environment: { PI_CODING_AGENT_DIR: agent, STEREO_VIEW_MOUSE_FILE: artifact },
    rawMode: false, tuiSize: { cols: WIDTH, rows: HEIGHT },
    extensions: [path.resolve("src/index.ts"), path.resolve("test/fixtures/mouse-probe.ts")],
    tools: ["bash"], conversation: [
      assistantMessage([toolCall({
        id: "tall", name: "bash", arguments: { command: "seq -f 'MOUSE OUTPUT %02.0f' 1 40" },
      })], { stopReason: "toolUse" }),
      assistantMessage([text(longProse()), toolCall({
        id: "short", name: "bash", arguments: { command: "echo MOUSE TOOL MARKER" },
      })], { stopReason: "toolUse" }),
      assistantMessage([text("MOUSE FINAL")]),
    ],
  }).run("MOUSE USER PROMPT");
  expect(run.providerRequests).toHaveLength(3);
  const settled: MouseProbe = JSON.parse(await readFile(artifact, "utf8"));
  probe = settled;
  divider = dividerColumn(settled.before);
}, 180_000);

afterAll(async () => {
  await Promise.all(scratch.splice(0).map(entry => rm(entry, { recursive: true, force: true })));
});

test("every gesture found its marker on a real screen", () => {
  expect(divider, "the panels need a divider to aim at").toBeGreaterThan(0);
  expect(observed().missing, "each gesture needs its marker visible").toEqual([]);
});

test("wheel over the Conversation moves it, so the gesture is not a no-op", () => {
  const seen = observed();
  expect(side(seen.afterConversationWheel, true), "Conversation should have scrolled").not.toEqual(side(seen.beforeWheel, true));
});

test("wheel over Conversation does not hand its leftover movement to Activity", () => {
  const seen = observed();
  expect(side(seen.afterConversationWheel, false), "Activity must not inherit the wheel").toEqual(side(seen.beforeWheel, false));
});

test("wheel over Activity moves Activity", () => {
  const seen = observed();
  expect(side(seen.afterActivityWheel, false), "Activity should have scrolled").not.toEqual(side(seen.afterConversationWheel, false));
});

test("wheel over Activity does not move Conversation", () => {
  const seen = observed();
  expect(side(seen.afterActivityWheel, true), "Conversation must not inherit the wheel").toEqual(side(seen.afterConversationWheel, true));
});

test("selecting in Conversation copies that column's prose, without styling", () => {
  const copied = observed().copied.conversation;
  expect(copied).toContain("MOUSE ANSWER");
  expect(copied).not.toContain("MOUSE TOOL MARKER");
  expect(copied).not.toMatch(/\x1b/);
});

test("selecting in Activity copies that column's tool line, without styling", () => {
  const copied = observed().copied.activity;
  expect(copied).toContain("MOUSE TOOL MARKER");
  expect(copied).not.toContain("MOUSE ANSWER");
  expect(copied).not.toMatch(/\x1b/);
});

test("extension input listeners never see mouse, so focus comes from the pane", () => {
  const seen = observed();
  expect(seen.sent.length, "the probe should have driven the pointer").toBeGreaterThan(0);
  expect(seen.inputs, "Pi's viewport consumes mouse input before extension listeners").toEqual([]);
});

test("a click inside Activity's tool output reaches the tool block", () => {
  const seen = observed();
  const lines = (frame: string[]): number => historyRows(frame).filter(row => row.includes("MOUSE OUTPUT")).length;
  expect(lines(seen.afterClick), "the click should have changed how the output is shown")
    .not.toEqual(lines(seen.afterActivityWheel));
});
