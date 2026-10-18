import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import path from "node:path";
import { afterAll, expect, test } from "vitest";

const root = path.resolve();
const scratch: string[] = [];

/** Extracts what npm would ship, so the test reads the artifact rather than the checkout. */
function packed(): { dir: string; manifest: Record<string, unknown>; files: Set<string> } {
  const where = mkdtempSync(path.join("/tmp", "sv-pack-"));
  scratch.push(where);
  execFileSync("npm", ["pack", "--pack-destination", where], { cwd: root, stdio: "ignore" });
  const tgz = execFileSync("ls", [where], { encoding: "utf8" }).split("\n").find(name => name.endsWith(".tgz"));
  expect(tgz, "npm pack should produce a tarball").toBeTruthy();
  const target = path.join(where, "package");
  execFileSync("tar", ["xzf", path.join(where, tgz as string), "-C", where], { stdio: "ignore" });
  const listed = execFileSync("tar", ["tzf", path.join(where, tgz as string)], { encoding: "utf8" })
    .split("\n").filter(Boolean).map(line => line.replace(/^package\//, ""));
  return {
    dir: target,
    manifest: JSON.parse(readFileSync(path.join(target, "package.json"), "utf8")) as Record<string, unknown>,
    files: new Set(listed),
  };
}

afterAll(() => {
  for (const where of scratch.splice(0)) rmSync(where, { recursive: true, force: true });
});

test("ships the source, the licence and the readme, and nothing else", () => {
  const { files } = packed();
  expect(files.has("package.json"), "the manifest must ship").toBe(true);
  expect(files.has("README.md")).toBe(true);
  expect(files.has("LICENSE"), "package.json promises MIT and the licence must be there").toBe(true);
  for (const name of files) {
    expect(name, `shipped file outside the promise: ${name}`).toMatch(/^(src\/[^/]+\.ts|README\.md|LICENSE|package\.json)$/);
  }
  const sources = [...files].filter(name => name.startsWith("src/"));
  expect(sources.length, "every module should ship").toBeGreaterThan(5);
});

test("leaves the development tree behind", () => {
  const { files } = packed();
  for (const name of files) {
    expect(name, "tests are not for the consumer").not.toMatch(/^test\//);
    expect(name, "dependencies resolve from the consumer").not.toMatch(/^node_modules\//);
    expect(name, "scratch is not content").not.toMatch(/^tmp\//);
  }
  expect(files.has("tsconfig.json")).toBe(false);
  expect(files.has("vitest.config.ts")).toBe(false);
});

test("declares the entry Pi loads and every module it needs is aboard", () => {
  const { dir, manifest, files } = packed();
  const pi = manifest.pi as { extensions?: string[] } | undefined;
  expect(pi?.extensions, "the manifest must name the extension for Pi to load").toEqual(["./src/index.ts"]);
  expect(files.has("src/index.ts")).toBe(true);

  const seen = new Set<string>();
  const queue = ["src/index.ts"];
  while (queue.length) {
    const name = queue.pop() as string;
    if (seen.has(name)) continue;
    seen.add(name);
    const text = readFileSync(path.join(dir, name), "utf8");
    for (const match of text.matchAll(/from "(\.[^"]*)"/g)) {
      const next = path.join(path.dirname(name), match[1]).replace(/\.js$/, ".ts");
      expect(existsSync(path.join(dir, next)), `${name} imports ${match[1]}, which does not ship`).toBe(true);
      expect(files.has(next), `${name} imports ${match[1]}, which is not in the package`).toBe(true);
      queue.push(next);
    }
    for (const match of text.matchAll(/from "([^."][^"]*)"/g)) {
      expect(match[1], "only Pi itself may be imported from outside").toMatch(/^@earendil-works\/pi/);
    }
  }
  expect(seen.size, "the entry should reach every module").toBeGreaterThanOrEqual(files.size - 3);
});

test("is loadable from where a consumer would install it", async () => {
  const { dir } = packed();
  const cwd = await mkdtemp(path.join("/tmp", "sv-load-"));
  scratch.push(cwd);
  // The extracted package carries no node_modules, so any dependency it could not
  // resolve from Pi's own install would fail here rather than on a user's machine.
  expect(existsSync(path.join(dir, "node_modules")), "the artifact must not carry dependencies").toBe(false);
  const entry = path.join(dir, "src/index.ts");
  const module = await import(`file://${entry}`);
  expect(typeof module.default, "the entry should export the extension").toBe("function");
  expect(module.default.length, "an extension takes the API").toBe(1);
});
