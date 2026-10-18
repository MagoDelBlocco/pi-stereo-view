import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { assistantMessage, PiIntegrationTest, text, toolCall } from "pi-coding-agent-test";
import { expect, test } from "vitest";

/**
 * Records the real Pi fullscreen component tree so pane routing is written
 * against observed component names rather than guesses. The artifact is a
 * diagnostic, not an assertion target; assertions live in the split tests.
 */
test("records the native fullscreen tree for a turn with thinking and a tool call", async () => {
  await mkdir(path.resolve("tmp"), { recursive: true });
  const cwd = await mkdtemp(path.resolve("tmp/probe-"));
  const agent = await mkdtemp(path.resolve("tmp/probe-agent-"));
  const artifact = path.resolve("tmp/tree-probe.json");
  try {
    const run = await new PiIntegrationTest({
      testName: "tree-probe", artifactsDir: path.resolve("tmp/test-runs"), cwd,
      piCommand: path.resolve("test/fixtures/pi-host.sh"), isolateUserResources: false,
      environment: { PI_CODING_AGENT_DIR: agent, STEREO_VIEW_PROBE_FILE: artifact },
      rawMode: false, tuiSize: { cols: 120, rows: 45 },
      extensions: [path.resolve("test/fixtures/tree-probe.ts")],
      tools: ["write"], conversation: [
        assistantMessage([text("PROBE ANSWER"), toolCall({
          id: "probe-write", name: "write",
          arguments: { path: path.join(cwd, "probe.txt"), content: "PROBE TOOL EFFECT" },
        })], { stopReason: "toolUse" }),
        assistantMessage([text("PROBE FINAL")]),
      ],
    }).run("PROBE PROMPT");
    expect(run.providerRequests).toHaveLength(2);
    expect(await readFile(path.join(cwd, "probe.txt"), "utf8")).toBe("PROBE TOOL EFFECT");
    await writeFile(artifact, await readFile(artifact, "utf8"));
  } finally {
    await Promise.all([cwd, agent].map(directory => rm(directory, { recursive: true, force: true })));
  }
}, 120_000);
