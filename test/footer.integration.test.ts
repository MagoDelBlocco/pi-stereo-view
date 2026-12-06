import { assistantMessage, text } from "pi-coding-agent-test";
import { expect, test } from "vitest";
import { plain } from "./fixtures/frames.ts";
import { settledFrame, source } from "./fixtures/run-pi.ts";

test("the split and compact footer share a real fullscreen frame", async () => {
  const frame = plain(await settledFrame({
    name: "compact-footer",
    extensions: [source()],
    conversation: [assistantMessage([text("FOOTER ANSWER")])],
    prompt: "FOOTER USER",
    requests: 1,
  }));
  const screen = frame.join("\n");
  expect(screen).toContain("FOOTER ANSWER");
  expect(screen).toMatch(/compact-footer-[^\n]* \| \d+[km]?\/\d+(?:\.\d+)?[km] \(\d+%\)/);
  expect(screen).not.toContain("⏥");
  expect(screen).not.toContain("decode ");
});
