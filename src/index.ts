import type { ExtensionAPI, ExtensionContext, Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { Text, type TUI } from "@earendil-works/pi-tui";
import { Handback } from "./handback.js";
import { TranscriptLayout } from "./layout.js";
import { bandTint } from "./tint.js";
import { THOUGHT } from "./thoughts.js";
import { installFooter } from "./footer.js";

/**
 * The band behind a rail row: the row's own colour, held as a tint stepped off the
 * surface a tool box is painted on.
 *
 * Both colours come from the theme, so the band follows a theme change and reads on
 * a light theme as well as a dark one. It is read when the row renders, because a
 * rail row outlives no theme more surely than it outlives a frame.
 */
function railBand(theme: Theme, mark: ThemeColor, text: string): string {
  return theme.style(text, { bg: bandTint(theme.colors[mark], theme.colors.toolPendingBg) });
}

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
  let handback: Handback | undefined;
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
    installFooter(ctx);
    // A folded thought reads the same whether Pi folded it or this column did.
    ctx.ui.setHiddenThinkingLabel(THOUGHT);
    layout?.dispose();
    // Whether the agent holds the screen is asked of the runtime, not remembered,
    // so a session opened on finished work reads the same as one that just ended.
    handback = new Handback(
      () => ctx.isIdle(),
      text => ctx.ui.theme.fg("success", text),
      text => railBand(ctx.ui.theme, "success", text),
      () => layout?.refresh(),
    );
    layout = new TranscriptLayout(
      message => ctx.ui.notify(message, "warning"),
      text => ctx.ui.theme.fg("border", text),
      text => ctx.ui.theme.italic(ctx.ui.theme.fg("thinkingText", text)),
      text => ctx.ui.theme.fg("accent", text),
      text => railBand(ctx.ui.theme, "accent", text),
      handback,
    );
    await mount(ctx);
  });

  // Switching TUI mode replaces Pi's renderer without telling extensions, so
  // the first message of a turn re-reads the current layout root.
  pi.on("message_start", (_event, ctx) => mount(ctx));

  // The run has fully settled, with no retry or queued work left: the user holds
  // the screen. An aborted run is recorded as aborted, so no completion is claimed.
  pi.on("agent_settled", event => handback?.settle(event.aborted));

  // A run beginning takes the screen back, and the handback on it becomes history.
  pi.on("before_agent_start", () => handback?.resume());
  pi.on("agent_start", () => handback?.resume());

  pi.on("session_shutdown", async () => {
    layout?.dispose();
    layout = undefined;
    handback = undefined;
  });
}
