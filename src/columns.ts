import { HStack, ScrollView, compositeTuiLine, type Component, type Container, type ScrollViewOptions, type TuiMouseEvent } from "@earendil-works/pi-tui";

/** Conversation takes 60% of the history area, Activity the rest. Fixed by design. */
export const CHAT_RATIO = 0.6;
export const MIN_CHAT = 24;
export const MIN_ACTIVITY = 28;
export const MIN_ROWS = 6;

/**
 * A history column.
 *
 * `scrollBy` reports no leftover movement, which matters because Pi's wheel
 * router hands whatever a view did not use to the primary scroll view. Without
 * that, a wheel over a short column would scroll the other one.
 *
 * `handleMouse` reports a press so the keyboard can follow the pointer, then
 * delegates as an unpatched view would: selection mapping, hit-testing and
 * expansion clicks remain Pi's own.
 */
class ColumnScroll extends ScrollView {
  constructor(document: Component, options: ScrollViewOptions, private readonly onPress: () => void) {
    super(document, options);
  }

  override scrollBy(lines: number): number {
    super.scrollBy(lines);
    return 0;
  }

  override handleMouse(event: TuiMouseEvent): ReturnType<Container["handleMouse"]> {
    if (event.type === "press") this.onPress();
    return super.handleMouse(event);
  }

  /**
   * Claims or releases this column as the one Pi's keyboard scrolls.
   *
   * Pi picks the primary scroll view from this flag on every layout pass, and
   * routes its own scroll keys to it. The flag is readonly in the typings but a
   * plain field at runtime, so claiming it is the least invasive way to move
   * the keyboard without reading key bytes or consuming any input.
   */
  markPrimary(claim: boolean): void {
    (this as unknown as { primary: boolean }).primary = claim;
  }
}

/** What the layout needs from a column: the right to claim the keyboard. */
export type ColumnHandle = Pick<ColumnScroll, "markPrimary">;

/**
 * A column view over one projection of Pi's history.
 *
 * `overscroll: "contain"` states that the column keeps what it is given, and
 * the scroll override above is what makes that claim true in practice.
 */
export function createColumn(document: Component, source: ScrollView, onPress: () => void): ColumnScroll {
  const options: ScrollViewOptions = {
    follow: "end",
    overscroll: "contain",
    scrollbar: source.scrollbar,
    scrollbarTrackStyle: source.scrollbarTrackStyle,
    scrollbarThumbStyle: source.scrollbarThumbStyle,
  };
  return new ColumnScroll(document, options, onPress);
}

/** The single column of glyphs between the panels. */
export function createDivider(rows: () => number, style: (text: string) => string): Component {
  return {
    render: () => Array.from({ length: rows() }, () => style("│")),
    invalidate() {},
  };
}

/**
 * Conversation and Activity side by side, with Conversation at a fixed width.
 *
 * HStack is kept, because that is what tells Pi's layout and mouse dispatch what
 * this is. Only `render` is replaced. Pi's version renders every child at the full
 * width to discover intrinsic widths, then renders each again at its allocated
 * width; for a scroll view the first pass composes the whole projection it was
 * asked to display, and the two widths make the leaf caches thrash between them.
 * The split's widths are known arithmetic, so one pass at the real width is enough.
 */
export class HistoryColumns extends HStack {
  constructor(chat: Component, divider: Component, activity: Component, chatWidth: number) {
    super([
      { component: chat, basis: chatWidth, shrink: 1, minSize: MIN_CHAT },
      { component: divider, basis: 1, shrink: 0 },
      { component: activity, basis: 0, grow: 1, minSize: MIN_ACTIVITY },
    ]);
  }

  /** Keep Conversation's share of the width as the terminal is resized. */
  setChatWidth(width: number): void {
    const chat = this.entries[0];
    if (chat.basis !== width) chat.basis = width;
  }

  /**
   * Conversation's share, the divider, and what is left for Activity. The minimums
   * are clamped here as well as declared on the entries: the entries feed Pi's layout
   * pass, which sizes each column's own box, while this feeds the composition, which
   * must agree with it.
   */
  private widthsFor(width: number): number[] {
    const divider = Math.max(0, Math.round(Number(this.entries[1].basis) || 1));
    const wanted = Math.round(Number(this.entries[0].basis) || MIN_CHAT);
    const room = Math.max(0, width - divider);
    const chat = Math.max(MIN_CHAT, Math.min(wanted, room - MIN_ACTIVITY));
    return [Math.min(chat, room), divider, Math.max(0, width - divider - chat)];
  }

  override render(width: number): string[] {
    const safeWidth = Math.max(1, width);
    const widths = this.widthsFor(safeWidth);
    const drawn = this.entries.map((entry, index) => (widths[index] <= 0 ? [] : entry.component.render(widths[index])));
    const height = drawn.reduce((tallest, lines) => Math.max(tallest, lines.length), 0);
    const lines = Array.from({ length: height }, () => "");
    let x = 0;
    for (const [index, panel] of drawn.entries()) {
      panel.forEach((row, position) => {
        lines[position] = compositeTuiLine(lines[position], row, x, widths[index], safeWidth);
      });
      x += widths[index];
    }
    return lines;
  }
}
