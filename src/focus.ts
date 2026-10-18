import type { Pane } from "./document.js";
import type { FitPolicy } from "./measurement.js";

/**
 * Which column the keyboard's scroll keys move.
 *
 * A press inside a column claims them. Nothing else does: hovering, dragging and
 * wheeling are not claims, and when the split is not showing, scrolling belongs
 * to the conversation as it does without this extension.
 */
export class FocusTracker {
  private focused: Pane = "chat";

  constructor(private readonly fit: FitPolicy) {}

  /** A press inside this column makes it the one the keyboard scrolls. */
  press(pane: Pane): void {
    this.focused = pane;
  }

  /** The column the keyboard should scroll. */
  get pane(): Pane {
    return this.fit.shown ? this.focused : "chat";
  }

  /** Back to the starting column, for a fresh or restored host. */
  reset(): void {
    this.focused = "chat";
  }
}
