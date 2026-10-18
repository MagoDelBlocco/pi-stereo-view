import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { assistantMessage, PiIntegrationTest, text, toolCall } from "pi-coding-agent-test";
import { afterAll, beforeAll, expect, test } from "vitest";
import { sameBody, visibleMarks } from "./fixtures/content.ts";
import { dividerColumn } from "./fixtures/frames.ts";
import { PAGE_DOWN, PAGE_UP, type PagingProbe } from "./fixtures/paging-probe.ts";

const WIDTH = 120;
const HEIGHT = 40;
const CHAT = "PAGE LINE";
const ACTIVITY = "PAGE OUTPUT";

/** Enough prose to scroll, with the marker on its last row so it stays visible. */
const longProse = (): string =>
  [...Array.from({ length: 40 }, (_value, index) => `- PAGE LINE ${String(index).padStart(2, "0")}`), "PAGE ANSWER"]
    .join("\n");

/**
 * Two tool outputs, numbered through, so the column still has room to page after
 * the first block is folded by a press. One block alone would fit the column
 * once folded, and a page key would prove nothing.
 */
const tall = (id: string, from: number, to: number) => assistantMessage([toolCall({
  id, name: "bash", arguments: { command: `seq -f 'PAGE OUTPUT %02.0f' ${from} ${to}` },
})], { stopReason: "toolUse" });

const scratch: string[] = [];
let probe: PagingProbe | undefined;
let divider = 0;

function observed(): PagingProbe {
  if (!probe) throw new Error("the paging probe did not run");
  return probe;
}

/** Which numbered rows one column shows, top to bottom. */
const shown = (frame: string[], keep: "left" | "right"): number[] =>
  visibleMarks(frame, divider, keep, keep === "left" ? CHAT : ACTIVITY);

/** Whether a column shows the same thing in two frames. */
const still = (before: string[], after: string[], keep: "left" | "right"): boolean =>
  sameBody(before, after, divider, keep);

beforeAll(async () => {
  await mkdir(path.resolve("tmp"), { recursive: true });
  const cwd = await mkdtemp(path.resolve("tmp/paging-"));
  const agent = await mkdtemp(path.resolve("tmp/paging-agent-"));
  const artifact = path.resolve("tmp/paging-probe.json");
  scratch.push(cwd, agent, artifact);
  const run = await new PiIntegrationTest({
    testName: "paging", artifactsDir: path.resolve("tmp/test-runs"), cwd,
    piCommand: path.resolve("test/fixtures/pi-host.sh"), isolateUserResources: false,
    environment: { PI_CODING_AGENT_DIR: agent, STEREO_VIEW_PAGING_FILE: artifact },
    rawMode: false, tuiSize: { cols: WIDTH, rows: HEIGHT },
    extensions: [path.resolve("src/index.ts"), path.resolve("test/fixtures/paging-probe.ts")],
    tools: ["bash"], conversation: [
      tall("tall-one", 1, 40),
      tall("tall-two", 41, 80),
      assistantMessage([text(longProse())]),
    ],
  }).run("PAGING USER PROMPT");
  expect(run.providerRequests).toHaveLength(3);
  const settled: PagingProbe = JSON.parse(await readFile(artifact, "utf8"));
  probe = settled;
  divider = dividerColumn(settled.before);
}, 180_000);

afterAll(async () => {
  await Promise.all(scratch.splice(0).map(entry => rm(entry, { recursive: true, force: true })));
});

test("the split is showing, with something to scroll in each column", () => {
  const seen = observed();
  expect(divider, "paging needs a divider to aim at").toBeGreaterThan(0);
  expect(shown(seen.before, "left").length, "Conversation must be scrollable").toBeGreaterThan(3);
  expect(shown(seen.before, "right").length, "Activity must be scrollable").toBeGreaterThan(3);
  expect(seen.clicks.map(click => click.spot.row), "every press needs a target row").not.toContain(-1);
});

test("PageUp pages the Conversation column before any press", () => {
  const seen = observed();
  expect(still(seen.before, seen.afterChatUp, "left"), "Conversation should page").toBe(false);
  expect(shown(seen.afterChatUp, "right"), "Activity must not page").toEqual(shown(seen.before, "right"));
});

test("a press inside Activity is answered by Activity alone", () => {
  const seen = observed();
  expect(shown(seen.afterActivityPress, "right"), "the pressed block should respond")
    .not.toEqual(shown(seen.afterChatUp, "right"));
  expect(still(seen.afterChatUp, seen.afterActivityPress, "left"), "the other column must not scroll")
    .toBe(true);
});

test("after that press, PageUp pages Activity and not Conversation", () => {
  const seen = observed();
  expect(shown(seen.afterActivityUp, "right"), "Activity should page")
    .not.toEqual(shown(seen.afterActivityPress, "right"));
  expect(still(seen.afterActivityPress, seen.afterActivityUp, "left"), "Conversation must not page")
    .toBe(true);
});

test("a press inside Conversation takes the keyboard without scrolling it", () => {
  const seen = observed();
  expect(still(seen.afterActivityUp, seen.afterChatPress, "left"), "the press must not scroll Conversation")
    .toBe(true);
  expect(still(seen.afterActivityUp, seen.afterChatPress, "right"), "nor may it disturb Activity")
    .toBe(true);
});

test("PageDown then pages Conversation and leaves Activity alone", () => {
  const seen = observed();
  expect(still(seen.afterChatPress, seen.afterChatDown, "left"), "Conversation should page").toBe(false);
  const paged = shown(seen.afterChatDown, "left");
  expect(paged[0], "paging away from the settled end reveals earlier rows")
    .toBeLessThan(shown(seen.before, "left")[0]);
  expect(still(seen.afterChatPress, seen.afterChatDown, "right"), "Activity must not page").toBe(true);
});

test("extensions never see Pi's scroll keys, so nothing consumes them", () => {
  const seen = observed();
  expect(seen.keys, "the probe should have paged both columns").toContain(PAGE_UP);
  expect(seen.keys).toContain(PAGE_DOWN);
  const pages = seen.heard.filter(data => data === PAGE_UP || data === PAGE_DOWN);
  expect(pages, "Pi's viewport consumes these before any extension listener").toEqual([]);
});
