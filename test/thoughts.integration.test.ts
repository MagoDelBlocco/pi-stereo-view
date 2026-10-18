import { assistantMessage, text, toolCall } from "pi-coding-agent-test";
import { beforeAll, expect, test } from "vitest";
import { columnOf } from "./fixtures/content.ts";
import { fixture, settledFrame, source } from "./fixtures/run-pi.ts";
import { dividerColumn } from "./fixtures/frames.ts";

const WIDTH = 120;

let frame: string[] = [];
let divider = 0;

/**
 * Two assistant messages, each given a thinking block by the injector: the first
 * went on to call a tool, so its thought is over; the second only answered.
 */
beforeAll(async () => {
  frame = await settledFrame({
    name: "thoughts",
    extensions: [source(), fixture("thinking-inject.ts")],
    prompt: "THOUGHTS USER",
    width: WIDTH,
    conversation: [
      assistantMessage([text("THOUGHTS ANSWER"), toolCall({
        id: "thoughts-bash", name: "bash", arguments: { command: "echo THOUGHTS TOOL MARKER" },
      })], { stopReason: "toolUse" }),
      assistantMessage([text("THOUGHTS FINAL")]),
    ],
  });
  divider = dividerColumn(frame);
}, 180_000);

test("the split is showing, with the agent's work on the right", () => {
  expect(divider, "the columns need a divider to aim at").toBeGreaterThan(0);
  expect(columnOf(frame, "THOUGHTS TOOL MARKER", divider)).toBe("right");
});

test("a thought the model followed with a tool call is folded to one line", () => {
  expect(columnOf(frame, "Thought", divider), "the folded line belongs to Activity").toBe("right");
});

test("every thought of a finished message is folded, none left spread out", () => {
  expect(frame.filter(line => line.includes("INJECTED THINKING")), "no thought of a settled turn should be open")
    .toEqual([]);
  const folded = frame.filter(line => line.includes("Thought"));
  expect(folded, "both thoughts folded, one line each").toHaveLength(2);
  expect(columnOf(frame, "Thought", divider), "folded thoughts belong to Activity").toBe("right");
});

test("Conversation keeps the prose and Pi's own opening block", () => {
  expect(columnOf(frame, "THOUGHTS ANSWER", divider)).toBe("left");
  expect(columnOf(frame, "THOUGHTS FINAL", divider)).toBe("left");
  expect(columnOf(frame, "[Extensions]", divider), "the opening block reads as conversation").toBe("left");
});
