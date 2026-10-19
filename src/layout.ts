import { VStack, type Component, type TUI } from "@earendil-works/pi-tui";
import type { BandStyle, RowStyle } from "./band.js";
import { Rail } from "./clock.js";
import { MIN_CHAT, MIN_ROWS, HistoryColumns, createColumn, createDivider } from "./columns.js";
import { Handback } from "./handback.js";
import { Panes } from "./panes.js";
import { Thoughts, type ThoughtStyle } from "./thoughts.js";
import { NativeDocument } from "./document.js";
import { FitPolicy, type Viewport } from "./measurement.js";
import { probeHistory, type NativeHistory } from "./structure.js";
import type { Pane } from "./document.js";

interface FullscreenTui extends TUI {
  layoutRoot?: Component;
  setLayoutRoot(component: Component | undefined): void;
}

/**
 * Marks the layout root this extension mounted.
 *
 * Reloading extensions does not dispose the previous copy, so without a mark a
 * second copy would mistake the split for an unsupported tree and warn. The
 * mark lets the new copy adopt the mount that is already working.
 */
const ROOT_MARK = "stereoViewRoot";

/**
 * Remembers Pi's own root on the root this extension mounted.
 *
 * Overwriting the layout root loses the reference to it, and after /reload the
 * copy that owns the mount is not the copy that took it. Without this, that copy
 * could leave the split mounted when it let go.
 */
const NATIVE_MARK = "stereoViewNativeRoot";

function isStereoRoot(candidate: unknown): boolean {
  return (candidate as Record<string, unknown>)?.[ROOT_MARK] === true;
}

function nativeOf(candidate: unknown): Component | undefined {
  return (candidate as Record<string, unknown> | undefined)?.[NATIVE_MARK] as Component | undefined;
}

function markStereoRoot(root: Component, native: Component): Component {
  const marked = root as unknown as Record<string, unknown>;
  marked[ROOT_MARK] = true;
  marked[NATIVE_MARK] = native;
  return root;
}

/**
 * Splits Pi's fullscreen history into Conversation and Activity columns.
 *
 * Pi's own layout root is replaced by a tree that keeps Pi's input dock and,
 * when the split cannot be shown, Pi's own transcript scroll view. Nothing in
 * Pi is patched: the native history document is projected, not edited.
 */
export class TranscriptLayout {
  private tui: FullscreenTui | undefined;
  private native: Component | undefined;
  private history: NativeHistory | undefined;
  private mounted: Component | undefined;
  private readonly fit = new FitPolicy();
  private readonly panes = new Panes(this.fit);
  private readonly thoughts: Thoughts;
  private splitShown = false;
  private warned: string | undefined;

  constructor(
    private readonly notify: (message: string) => void,
    private readonly style: (text: string) => string,
    thought: ThoughtStyle,
    private readonly clock: RowStyle,
    private readonly clockBand: BandStyle | undefined,
    private readonly handback: Handback,
  ) {
    this.thoughts = new Thoughts(thought, () => this.tui?.requestRender());
  }

  /** Mounts the split on Pi's fullscreen layout, or leaves the native one. */
  attach(tui: TUI): void {
    const host = tui as unknown as FullscreenTui;
    if (isStereoRoot(host.layoutRoot)) {
      this.adopt(host);
      return;
    }
    const probe = probeHistory(tui);
    if (!probe.ok) return this.fallback(host, probe.reason);
    if (this.showing(host)) return;
    this.mount(host, probe.history);
  }

  /** Takes over responsibility for a split an earlier copy of this extension mounted. */
  private adopt(host: FullscreenTui): void {
    this.tui = host;
    this.mounted = host.layoutRoot;
    this.native = nativeOf(host.layoutRoot);
  }

  /** Whether Pi is currently showing this split. */
  isMounted(): boolean {
    return this.mounted !== undefined && this.tui?.layoutRoot === this.mounted;
  }

  /** Draws again, for a change the tree itself does not show. */
  refresh(): void {
    this.tui?.requestRender();
  }

  /** The column keyboard paging should move. */
  get focusPane(): Pane {
    return this.panes.pane;
  }

  /** Reports a problem once per cause, so repeated retries cannot spam the user. */
  warnOnce(reason: string): void {
    if (this.warned === reason) return;
    this.warned = reason;
    this.notify(reason);
  }

  /** Restores Pi's own layout root and forgets this host. */
  dispose(): void {
    if (this.tui) this.restore(this.tui);
    this.tui = undefined;
    this.native = undefined;
    this.history = undefined;
    this.mounted = undefined;
    this.fit.reset();
    this.panes.reset();
    this.splitShown = false;
  }

  /** Whether Pi is still showing the root this layout mounted on a host. */
  private showing(host: FullscreenTui): boolean {
    return this.tui === host && this.mounted !== undefined && host.layoutRoot === this.mounted;
  }

  private mount(host: FullscreenTui, history: NativeHistory): void {
    this.tui = host;
    this.history = history;
    this.fit.reset();
    this.panes.reset();
    const columns = new HistoryColumns(
      this.column(history, "chat"),
      createDivider(() => host.terminal.rows, this.style),
      this.column(history, "activity"),
      MIN_CHAT,
    );
    this.mounted = markStereoRoot(this.root(history, columns), history.root);
    this.native = history.root;
    host.setLayoutRoot(this.mounted);
    host.requestRender();
  }

  /** One column, reporting a press so the keyboard can follow the pointer. */
  private column(history: NativeHistory, pane: Pane) {
    const pressed = (): void => this.pressed(pane);
    const view = createColumn(
      new NativeDocument(history.document, pane, this.thoughts, new Rail(this.clock, this.clockBand), this.handback),
      history.transcript,
      pressed,
    );
    this.panes.add(pane, view);
    return view;
  }

  /** A press inside a column hands that column the keyboard, then redraws. */
  private pressed(pane: Pane): void {
    this.panes.press(pane);
    this.tui?.requestRender();
  }

  /**
   * The replacement layout root. The columns entry is asked first, so the
   * native transcript entry below it reads this pass's decision.
   */
  private root(history: NativeHistory, columns: HistoryColumns): Component {
    return new VStack([
      { component: columns, basis: 0, grow: 1, minSize: MIN_ROWS, visible: (viewport: Viewport) => this.shown(columns, viewport) },
      { component: history.transcript, basis: 0, grow: 1, minSize: 1, visible: () => !this.splitShown },
      { component: history.dock, basis: "auto", shrink: 0, minSize: 1 },
    ]);
  }

  private shown(columns: HistoryColumns, viewport: Viewport): boolean {
    const dock = this.history?.dock;
    const fit = dock ? this.fit.decide(dock, viewport) : { fits: false, chatWidth: MIN_CHAT };
    columns.setChatWidth(fit.chatWidth);
    this.splitShown = fit.fits;
    return fit.fits;
  }

  /** Puts Pi's own root back, when this layout is the one that host is showing. */
  private restore(host: FullscreenTui): void {
    const native = this.native;
    if (native && this.showing(host)) host.setLayoutRoot(native);
  }

  private fallback(host: FullscreenTui, reason: string): void {
    this.restore(host);
    this.warnOnce(reason);
  }
}
