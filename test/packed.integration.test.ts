import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, expect, test } from "vitest";
import { columnOf } from "./fixtures/content.ts";
import { settledFrame } from "./fixtures/run-pi.ts";
import { dividerColumn } from "./fixtures/frames.ts";

const where = mkdtempSync(path.join("/tmp", "sv-load-real-"));
afterAll(() => rmSync(where, { recursive: true, force: true }));

test("real Pi loads the packaged artifact and splits the history", async () => {
  execFileSync("npm", ["pack", "--pack-destination", where], { cwd: path.resolve(), stdio: "ignore" });
  const tgz = execFileSync("ls", [where], { encoding: "utf8" }).split("\n").find(n => n.endsWith(".tgz"));
  execFileSync("tar", ["xzf", path.join(where, tgz as string), "-C", where], { stdio: "ignore" });
  const entry = path.join(where, "package", "src", "index.ts");
  const frame = await settledFrame({
    name: "packed-load",
    extensions: [entry],
    prompt: "PACKED USER PROMPT",
    requests: 1,
    width: 120,
    conversation: [],
  });
  const divider = dividerColumn(frame);
  expect(divider, "the packed extension should still split the history").toBeGreaterThan(0);
  expect(columnOf(frame, "PACKED USER PROMPT", divider), "and file the prompt left").toBe("left");
}, 180_000);
