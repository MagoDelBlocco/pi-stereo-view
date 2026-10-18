import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text, type TUI } from "@earendil-works/pi-tui";

type Host = TUI & { getScreenLines(): string[] };

/** Captures real terminal frames once the scripted turn has settled. */
export default function frameCapture(pi: ExtensionAPI): void {
  let tui: Host | undefined;

  const capture = async (): Promise<string[]> => {
    tui!.requestRender(true);
    await setImmediate();
    return tui!.getScreenLines();
  };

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
    const file = process.env.STEREO_VIEW_FRAMES_FILE ?? path.join(ctx.cwd, "frames.json");
    await writeFile(file, JSON.stringify({ settled: await capture() }));
  });
}
