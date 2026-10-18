import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, Text, type TUI } from "@earendil-works/pi-tui";

/** A point on screen, in 0-based rows and columns; SGR wants one-based. */
type Spot = { row: number; column: number };

type Host = TUI & {
  getScreenLines(): string[];
  handleTerminalInput(data: string): void;
  copyActiveSelectionToClipboard(): Promise<boolean>;
  copyTextToClipboard(text: string): Promise<boolean>;
  resetTextSelection(): void;
};

export interface MouseProbe {
  before: string[];
  beforeWheel: string[];
  afterConversationWheel: string[];
  afterActivityWheel: string[];
  afterClick: string[];
  copied: Record<string, string>;
  missing: string[];
  /** The sequences this probe injected, and what an input listener observed. */
  sent: string[];
  /** What an extension input listener heard: nothing, for mouse input. */
  inputs: string[];
}

/** Every sequence injected, so the test can compare it with what was heard. */
const sent: string[] = [];

/**
 * An input listener registered through the extension API.
 *
 * It exists to record what extensions actually hear. Pi's viewport registers
 * its own listener at construction and consumes mouse input there, so this one
 * hears nothing, which is why focus is taken from the columns instead.
 */
const heard: string[] = [];
export function listenForPointerInput(onInput: (handler: (data: string) => undefined) => void): void {
  onInput(data => {
    if (data.startsWith("\x1b[<")) heard.push(data);
    return undefined;
  });
}

const capture = async (tui: Host): Promise<string[]> => {
  tui.requestRender(true);
  await setImmediate();
  return tui.getScreenLines();
};

/** Where a marker first appears on screen. */
function locate(frame: string[], marker: string): Spot | undefined {
  for (const [row, line] of frame.entries()) {
    const column = stripTerminalSequences(line).indexOf(marker);
    if (column >= 0) return { row, column };
  }
  return undefined;
}

/** The spot holding a marker, recorded as missing when it is not on screen. */
function spotOf(frame: string[], marker: string, missing: string[]): Spot | undefined {
  const spot = locate(frame, marker);
  if (!spot) missing.push(marker);
  return spot;
}

/** One SGR mouse sequence at a spot. */
function send(tui: Host, button: number, spot: Spot, suffix = "M"): void {
  const sequence = `\x1b[<${button};${spot.column + 1};${spot.row + 1}${suffix}`;
  sent.push(sequence);
  tui.handleTerminalInput(sequence);
}

/** A wheel gesture: SGR button 64 is up, 65 is down. */
async function wheel(tui: Host, spot: Spot, notches: number, button: number): Promise<void> {
  for (let index = 0; index < notches; index++) {
    send(tui, button, spot);
    await setImmediate();
  }
}

async function click(tui: Host, spot: Spot): Promise<void> {
  send(tui, 0, spot);
  await setImmediate();
  send(tui, 0, spot, "m");
  await setImmediate();
}

/** Press, drag, release: the gesture a user makes to select text. */
async function drag(tui: Host, from: Spot, to: Spot): Promise<void> {
  send(tui, 0, from);
  await setImmediate();
  send(tui, 32, to);
  await setImmediate();
  send(tui, 0, to, "m");
  await setImmediate();
}

/** Selects a marker and returns exactly what was handed to the clipboard. */
async function selectAndCopy(tui: Host, frame: string[], marker: string, missing: string[]): Promise<string> {
  const start = spotOf(frame, marker, missing);
  if (!start) return "";
  const copied: string[] = [];
  const original = tui.copyTextToClipboard;
  tui.copyTextToClipboard = async (text: string): Promise<boolean> => {
    copied.push(text);
    return true;
  };
  try {
    await drag(tui, start, { row: start.row, column: start.column + marker.length - 1 });
    await tui.copyActiveSelectionToClipboard();
    tui.resetTextSelection();
  } finally {
    tui.copyTextToClipboard = original;
  }
  return copied.join("|");
}

/**
 * Wheels over the pane holding a marker and returns the frame that follows.
 *
 * The gesture is deliberately long: the pointer stays on one pane until that
 * pane hits its boundary and has movement left over. Leftover delta is what a
 * neighbouring pane could steal, so this is what gives the check its teeth.
 */
async function wheelOver(tui: Host, frame: string[], marker: string, button: number, missing: string[]): Promise<string[]> {
  const spot = spotOf(frame, marker, missing);
  if (!spot) return frame;
  await wheel(tui, spot, 30, button);
  return capture(tui);
}

/** Clicks the block holding a marker, to test hit coordinates in tool output. */
async function clickBlock(tui: Host, frame: string[], marker: string, missing: string[]): Promise<string[]> {
  const spot = spotOf(frame, marker, missing);
  if (!spot) return frame;
  await click(tui, spot);
  return capture(tui);
}

async function runProbe(tui: Host): Promise<MouseProbe> {
  const missing: string[] = [];
  const before = await capture(tui);
  const copied: Record<string, string> = {};
  copied.conversation = await selectAndCopy(tui, before, "MOUSE ANSWER", missing);
  copied.activity = await selectAndCopy(tui, await capture(tui), "MOUSE TOOL MARKER", missing);
  const beforeWheel = await capture(tui);
  const afterConversationWheel = await wheelOver(tui, beforeWheel, "MOUSE ANSWER", 64, missing);
  const afterActivityWheel = await wheelOver(tui, afterConversationWheel, "MOUSE OUTPUT", 64, missing);
  const afterClick = await clickBlock(tui, afterActivityWheel, "MOUSE OUTPUT", missing);
  return { before, beforeWheel, afterConversationWheel, afterActivityWheel, afterClick, copied, missing, sent: [...sent], inputs: [...heard] };
}

/** Drives real SGR pointer gestures once the scripted turn has settled. */
export default function mouseProbe(pi: ExtensionAPI): void {
  let tui: Host | undefined;

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    listenForPointerInput(handler => ctx.ui.onTerminalInput(handler));
    let finish: () => void = () => {};
    await ctx.ui.custom<void>((host, _theme, _keys, done) => {
      tui = host as Host;
      finish = done;
      return new Text("", 0, 0);
    }, { overlay: true, overlayOptions: { visible: () => false, nonCapturing: true }, onHandle: () => finish() });
  });

  pi.on("agent_before_settle", async (_event, ctx) => {
    if (!tui) return;
    const file = process.env.STEREO_VIEW_MOUSE_FILE ?? path.join(ctx.cwd, "mouse-probe.json");
    await writeFile(file, JSON.stringify(await runProbe(tui)));
  });
}
