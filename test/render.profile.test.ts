import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { assistantMessage, text, toolCall } from "pi-coding-agent-test";
import { beforeAll, expect, test } from "vitest";
import { report, median } from "./fixtures/report.ts";
import { type RenderProfile } from "./fixtures/render-profile.ts";
import { fixture, settledFrame, source } from "./fixtures/run-pi.ts";

const TURNS = 8;
const LINES = 30;
const artifact = path.resolve("tmp/render-profile.json");

let profile: RenderProfile | undefined;

beforeAll(async () => {
  const conversation = Array.from({ length: TURNS }, (_value, index) => assistantMessage([
    text(`PROFILE ANSWER ${index}`),
    // Thinking is what the split renders twice, so a profile without it would flatter us.
    toolCall({ id: `profile-${index}`, name: "bash", arguments: { command: `seq -f 'PROFILE OUTPUT ${index} %02.0f' 1 ${LINES}` } }),
  ], { stopReason: "toolUse" })).concat(assistantMessage([text("PROFILE FINAL")]));
  await settledFrame({
    name: "render-profile",
    extensions: [source(), fixture("thinking-inject.ts"), fixture("render-profile.ts")],
    prompt: "PROFILE USER PROMPT",
    requests: TURNS + 1,
    width: 120,
    height: 40,
    environment: { STEREO_VIEW_PROFILE_FILE: artifact },
    conversation,
  });
  profile = JSON.parse(await readFile(artifact, "utf8")) as RenderProfile;
  await rm(artifact, { force: true });
}, 300_000);

test("the split was showing while the workload was measured", () => {
  expect((profile as unknown as { failed?: string })?.failed, "the probe should not have failed").toBeUndefined();
  expect(profile?.mounted, "the split must be mounted to compare against it").toBe(true);
  expect(profile?.messages, "the session should be long enough to measure").toBeGreaterThan(TURNS);
  expect(profile?.content, "and hold enough rows for a frame to cost anything").toBeGreaterThan(200);
});

test("a redraw stays cheap beside unsplit Pi", () => {
  const ours = profile as RenderProfile;
  report(ours, ours.split, ours.native);
  expect(median(ours.split.frame), "a full redraw must fit inside a frame budget").toBeLessThan(16);
  expect(median(ours.split.cold), "a pass with every cache dropped must stay near Pi's")
    .toBeLessThanOrEqual(median(ours.native.cold) * 5 + 3);
});
