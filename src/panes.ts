import type { Pane } from "./document.js";
import type { FitPolicy } from "./measurement.js";
import { FocusTracker } from "./focus.js";
import type { ColumnHandle } from "./columns.js";

/**
 * The two columns, and which one the keyboard belongs to.
 *
 * Pi routes its own scroll keys to whichever scroll view the layout marks as
 * primary, choosing that view on every pass from its `primary` flag. Claiming
 * the flag for the column the pointer last pressed in is therefore enough to
 * move the keyboard with the mouse, with no key bytes read and nothing consumed:
 * page size, overlap, key releases, remapping and the rest of Pi's scroll keys
 * all stay Pi's own.
 */
export class Panes {
  private readonly views = new Map<Pane, ColumnHandle>();
  private readonly focus: FocusTracker;
  constructor(fit: FitPolicy) {
    this.focus = new FocusTracker(fit);
  }

  /** Registers a column so the keyboard can be moved to it. */
  add(pane: Pane, view: ColumnHandle): void {
    this.views.set(pane, view);
    view.markPrimary(pane === this.focus.pane);
  }

  /** A press inside this column gives it the keyboard. */
  press(pane: Pane): void {
    this.focus.press(pane);
    this.claim();
  }

  /** The column the keyboard currently belongs to. */
  get pane(): Pane {
    return this.focus.pane;
  }

  /** Back to Conversation, and forget the columns, for a released host. */
  reset(): void {
    this.focus.reset();
    this.claim();
  }

  /** Hands the keyboard to the focused column and to no other. */
  private claim(): void {
    for (const [pane, view] of this.views) view.markPrimary(pane === this.focus.pane);
  }
}
