import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text, type TUI } from "@earendil-works/pi-tui";
import { dividerColumn, historyRows } from "./frames.ts";

type Spot = { row: number; column: number };

type Host = TUI & {
  getScreenLines(): string[];
  handleTerminalInput(data: string): void;
};

export const PAGE_UP = "\x1b[5~";
export const PAGE_DOWN = "\x1b[6~";

export interface PagingProbe {
  before: string[];
  afterChatUp: string[];
  /** A press inside Activity's tool output: it collapses that block, and focuses. */
  afterActivityPress: string[];
  afterActivityUp: string[];
  afterChatPress: string[];
  afterChatDown: string[];
  /** Where the probe pressed, and what it was aiming at. */
  clicks: { label: string; spot: Spot }[];
  keys: string[];
  heard: string[];
}

const keys: string[] = [];
const clicks: { label: string; spot: Spot }[] = [];

/** An extension input listener, recording what extensions hear. */
const heard: string[] = [];

const capture = async (tui: Host): Promise<string[]> => {
  tui.requestRender(true);
  await setImmediate();
  return tui.getScreenLines();
};

async function press(tui: Host, label: string, spot: Spot): Promise<void> {
  clicks.push({ label, spot });
  const at = (button: number, suffix: string): void =>
    tui.handleTerminalInput(`\x1b[<${button};${spot.column + 1};${spot.row + 1}${suffix}`);
  at(0, "M");
  await setImmediate();
  at(0, "m");
  await setImmediate();
}

async function pages(tui: Host, key: string, times: number): Promise<void> {
  for (let index = 0; index < times; index++) {
    keys.push(key);
    tui.handleTerminalInput(key);
    await setImmediate();
  }
}

/** The first row showing one of the tool output's numbered lines. */
function outputRow(rows: string[], divider: number): number {
  return rows.findIndex(row => /PAGE OUTPUT \d/.test(row.slice(divider + 1)));
}

/** The first row showing Conversation prose, which is never interactive. */
function proseRow(rows: string[], divider: number): number {
  return rows.findIndex(row => row.slice(0, divider).trim().length > 0);
}

/** Pages the columns, moving the keyboard between them with presses. */
async function runProbe(tui: Host): Promise<PagingProbe> {
  const before = await capture(tui);
  await pages(tui, PAGE_UP, 2);
  const afterChatUp = await capture(tui);
  const divider = dividerColumn(afterChatUp);
  const rows = historyRows(afterChatUp);
  await press(tui, "activity-output", { row: outputRow(rows, divider), column: divider + 10 });
  const afterActivityPress = await capture(tui);
  await pages(tui, PAGE_UP, 1);
  const afterActivityUp = await capture(tui);
  await press(tui, "conversation-prose", { row: proseRow(rows, divider), column: 3 });
  const afterChatPress = await capture(tui);
  await pages(tui, PAGE_DOWN, 1);
  const afterChatDown = await capture(tui);
  return {
    before, afterChatUp, afterActivityPress, afterActivityUp, afterChatPress, afterChatDown,
    clicks, keys, heard: [...heard],
  };
}

/** Drives paging keys and column presses once the scripted turn has settled. */
export default function pagingProbe(pi: ExtensionAPI): void {
  let tui: Host | undefined;

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    ctx.ui.onTerminalInput(data => {
      heard.push(data);
      return undefined;
    });
    let finish: () => void = () => {};
    await ctx.ui.custom<void>((host, _theme, _keys, done) => {
      tui = host as Host;
      finish = done;
      return new Text("", 0, 0);
    }, { overlay: true, overlayOptions: { visible: () => false, nonCapturing: true }, onHandle: () => finish() });
  });

  pi.on("agent_before_settle", async (_event, ctx) => {
    if (!tui) return;
    const file = process.env.STEREO_VIEW_PAGING_FILE ?? path.join(ctx.cwd, "paging-probe.json");
    await writeFile(file, JSON.stringify(await runProbe(tui)));
  });
}
