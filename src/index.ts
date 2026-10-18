import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text, type TUI } from "@earendil-works/pi-tui";
import { TranscriptLayout } from "./layout.js";
import { THOUGHT } from "./thoughts.js";

/**
 * Takes Pi's TUI without displaying anything.
 *
 * Pi only hands the TUI to custom UI, and it must be asked through an overlay.
 * The overlay is invisible, does not capture input, and closes as soon as it
 * is shown, so the turn is not interrupted.
 */
async function observeTui(ctx: ExtensionContext, report: (reason: string) => void, use: (tui: TUI) => void): Promise<void> {
  let finish: () => void = () => {};
  try {
    await ctx.ui.custom<void>((tui, _theme, _keys, done) => {
      finish = done;
      use(tui);
      return new Text("", 0, 0);
    }, { overlay: true, overlayOptions: { visible: () => false, nonCapturing: true }, onHandle: () => finish() });
  } catch (error) {
    report("pi-stereo-view: could not read Pi's layout - " + (error instanceof Error ? error.message : String(error)));
  }
}

/**
 * Splits Pi's fullscreen history into a Conversation column and an Activity
 * column, automatically, with no commands and no settings.
 */
export default function stereoView(pi: ExtensionAPI): void {
  let layout: TranscriptLayout | undefined;
  let observing = false;

  const mount = async (ctx: ExtensionContext): Promise<void> => {
    if (!layout || observing || layout.isMounted()) return;
    observing = true;
    try {
      await observeTui(ctx, reason => layout?.warnOnce(reason), tui => layout?.attach(tui));
    } finally {
      observing = false;
    }
  };

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    // A folded thought reads the same whether Pi folded it or this column did.
    ctx.ui.setHiddenThinkingLabel(THOUGHT);
    layout?.dispose();
    layout = new TranscriptLayout(
      message => ctx.ui.notify(message, "warning"),
      text => ctx.ui.theme.fg("border", text),
      text => ctx.ui.theme.italic(ctx.ui.theme.fg("thinkingText", text)),
      text => ctx.ui.theme.fg("accent", text),
    );
    await mount(ctx);
  });

  // Switching TUI mode replaces Pi's renderer without telling extensions, so
  // the first message of a turn re-reads the current layout root.
  pi.on("message_start", (_event, ctx) => mount(ctx));

  pi.on("session_shutdown", async () => {
    layout?.dispose();
    layout = undefined;
  });
}
