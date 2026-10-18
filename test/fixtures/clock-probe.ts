import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text, type TUI } from "@earendil-works/pi-tui";

/** The prose each scripted answer carries, so a row can be traced to its entry. */
export const MARKERS = ["CLOCK ANSWER", "CLOCK FINAL ANSWER"];

type Host = TUI & { getScreenLines(): string[] };

export interface ClockProbe {
  frame: string[];
  /** When each answer's message was asked for, as the session stored it. */
  truth: Record<string, number>;
}

interface Entry {
  type: string;
  message?: { role?: string; timestamp?: number; content?: { type: string; text?: string }[] };
}

/** The moment the session recorded for each answer, read from the transcript. */
function truth(ctx: ExtensionContext): Record<string, number> {
  const found: Record<string, number> = {};
  for (const entry of ctx.sessionManager.getBranch() as unknown as Entry[]) {
    const message = entry.type === "message" ? entry.message : undefined;
    const at = message?.timestamp;
    if (message?.role !== "assistant" || typeof at !== "number") continue;
    const prose = (message.content ?? []).filter(part => part.type === "text").map(part => part.text).join(" ");
    for (const marker of MARKERS) if (prose.includes(marker)) found[marker] = at;
  }
  return found;
}

/** Records the settled frame beside the times the session actually holds. */
export default function clockProbe(pi: ExtensionAPI): void {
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

  pi.on("agent_before_settle", async (_event, ctx) => {
    if (!tui) return;
    tui.requestRender(true);
    await new Promise(resolve => setImmediate(resolve));
    const probe: ClockProbe = { frame: tui.getScreenLines(), truth: truth(ctx) };
    await writeFile(process.env.STEREO_VIEW_CLOCK_FILE ?? path.join(ctx.cwd, "clock-probe.json"), JSON.stringify(probe));
  });
}
