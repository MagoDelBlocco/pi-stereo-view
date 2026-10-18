import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { type PiIntegrationTestOptions, PiIntegrationTest } from "pi-coding-agent-test";
import { expect } from "vitest";

type Conversation = NonNullable<PiIntegrationTestOptions["conversation"]>;

const WIDTH = 120;
const HEIGHT = 45;

export interface SettledRun {
  /** Names the run's artifacts and scratch directories. */
  name: string;
  /** Extensions under test; the frame recorder is added by this helper. */
  extensions: string[];
  conversation: Conversation;
  prompt: string;
  requests?: number;
  width?: number;
  height?: number;
  /** Extra environment for the run, such as where a probe should write. */
  environment?: Record<string, string>;
}

/**
 * Runs one scripted turn with the extension loaded, and returns the settled frame.
 *
 * Scratch and artifact are removed here, so a suite cannot pass by reading a
 * frame left behind by an earlier run.
 */
export async function settledFrame(options: SettledRun): Promise<string[]> {
  const { name, extensions, conversation, prompt } = options;
  await mkdir(path.resolve("tmp"), { recursive: true });
  const cwd = await mkdtemp(path.resolve("tmp/" + name + "-"));
  const agent = await mkdtemp(path.resolve("tmp/" + name + "-agent-"));
  const artifact = path.resolve("tmp/" + name + "-frames.json");
  const run = await new PiIntegrationTest({
    testName: name,
    artifactsDir: path.resolve("tmp/test-runs"),
    cwd,
    piCommand: path.resolve("test/fixtures/pi-host.sh"),
    isolateUserResources: false,
    environment: { PI_CODING_AGENT_DIR: agent, STEREO_VIEW_FRAMES_FILE: artifact, ...options.environment },
    rawMode: false,
    tuiSize: { cols: options.width ?? WIDTH, rows: options.height ?? HEIGHT },
    extensions: [...extensions, path.resolve("test/fixtures/frame-capture.ts")],
    tools: ["bash"],
    conversation,
  }).run(prompt);
  expect(run.providerRequests).toHaveLength(options.requests ?? 2);
  const frame: string[] = JSON.parse(await readFile(artifact, "utf8")).settled;
  await Promise.all([cwd, agent, artifact].map(entry => rm(entry, { recursive: true, force: true })));
  return frame;
}

/** Absolute path of a fixture, as Pi's extension loader wants it. */
export const fixture = (name: string): string => path.resolve("test/fixtures/" + name);

/** Absolute path of the extension under test. */
export const source = (): string => path.resolve("src/index.ts");
