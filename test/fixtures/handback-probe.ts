import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, Text, type TUI } from "@earendil-works/pi-tui";
import { TURN_COMPLETED } from "../../src/handback.ts";

/** A point on screen, in 0-based rows and columns; SGR wants one-based. */
type Spot = { row: number; column: number };

type Host = TUI & {
  getScreenLines(): string[];
  handleTerminalInput(data: string): void;
  copyActiveSelectionToClipboard(): Promise<boolean>;
  copyTextToClipboard(text: string): Promise<boolean>;
  resetTextSelection(): void;
};

export interface HandbackProbe {
  /** The screen once Pi had reported the run settled. */
  frame: string[];
  /** What the runtime answered about being idle, at that moment. */
  idle: boolean;
  /** Exactly what a selection over the mark handed to the clipboard. */
  copied: string;
}

/** Where the mark first appears on screen. */
function locate(frame: string[]): Spot | undefined {
  for (const [row, line] of frame.entries()) {
    const column = stripTerminalSequences(line).indexOf(TURN_COMPLETED);
    if (column >= 0) return { row, column };
  }
  return undefined;
}

/** One SGR mouse sequence at a spot. */
function send(tui: Host, button: number, spot: Spot, suffix = "M"): void {
  tui.handleTerminalInput(`\x1b[<${button};${spot.column + 1};${spot.row + 1}${suffix}`);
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

/** Drags across the mark and returns exactly what was handed to the clipboard. */
async function copyMark(tui: Host, frame: string[]): Promise<string> {
  const spot = locate(frame);
  if (!spot) return "";
  const copied: string[] = [];
  const original = tui.copyTextToClipboard;
  tui.copyTextToClipboard = async (text: string): Promise<boolean> => {
    copied.push(text);
    return true;
  };
  try {
    await drag(tui, spot, { row: spot.row, column: spot.column + TURN_COMPLETED.length - 1 });
    await tui.copyActiveSelectionToClipboard();
    tui.resetTextSelection();
  } finally {
    tui.copyTextToClipboard = original;
  }
  return copied.join("|");
}

/**
 * Reads the screen after the run settled.
 *
 * The frame Pi writes during a run is captured before settlement, so it can
 * never show the handback; this probe waits for the event itself.
 */
export default function handbackProbe(pi: ExtensionAPI): void {
  let tui: Host | undefined;

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    let finish: () => void = () => {};
    await ctx.ui.custom<void>((host, _theme, _keys, done) => {
      tui = host as Host;
      finish = done;
      return new Text("", 0, 0);
    }, { overlay: true, overlayOptions: { visible: () => false, nonCapturing: true }, onHandle: () => finish() });
  });

  pi.on("agent_settled", async (_event, ctx) => {
    if (!tui) return;
    tui.requestRender(true);
    await setImmediate();
    const frame = tui.getScreenLines();
    const file = process.env.STEREO_VIEW_HANDBACK_FILE ?? path.join(ctx.cwd, "handback-probe.json");
    await writeFile(file, JSON.stringify({ frame, idle: ctx.isIdle(), copied: await copyMark(tui, frame) } satisfies HandbackProbe));
  });
}
