import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text, type TUI } from "@earendil-works/pi-tui";

/**
 * Takes Pi's TUI without displaying anything.
 *
 * Pi only hands the TUI to custom UI, and it must be asked through an overlay. The
 * overlay is invisible, captures nothing, and closes as soon as it is shown, so the
 * turn is not interrupted. Fixtures need the same door the extension does.
 */
export async function borrowTui<Host extends TUI = TUI>(ctx: ExtensionContext): Promise<Host | undefined> {
  let taken: Host | undefined;
  let finish: () => void = () => {};
  await ctx.ui.custom<void>(
    (tui, _theme, _keys, done) => {
      taken = tui as Host;
      finish = done;
      return new Text("", 0, 0);
    },
    { overlay: true, overlayOptions: { visible: () => false, nonCapturing: true }, onHandle: () => finish() },
  );
  return taken;
}
