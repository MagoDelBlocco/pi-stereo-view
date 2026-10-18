import type { VStack } from "@earendil-works/pi-tui";
import { CHAT_RATIO, MIN_ACTIVITY, MIN_CHAT, MIN_ROWS } from "./columns.js";

/** The area a stack is being laid out in, as Pi reports it to visibility checks. */
export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface Fit {
  readonly fits: boolean;
  readonly chatWidth: number;
}

/**
 * Deep enough to split, with a band so that another extension adding a status
 * line to the input dock cannot flip the split on and off.
 */
const DEEP_ENOUGH = MIN_ROWS + 1;
const HYSTERESIS = 2;

/**
 * Decides, once per layout pass, whether the columns fit.
 *
 * Pi passes the same viewport object to every entry of a stack in one pass, so
 * that identity marks a new pass. The input dock is measured at most once per
 * pass as a result, which keeps this extension's own render cost flat.
 */
export class FitPolicy {
  private pass: (Fit & { viewport: Viewport }) | undefined;
  private active = false;

  /** Whether the split is shown for this pass; also refreshes the column width. */
  decide(dock: VStack, viewport: Viewport): Fit {
    if (this.pass?.viewport !== viewport) this.pass = { viewport, ...this.measure(dock, viewport) };
    this.active = this.pass.fits;
    return this.pass;
  }

  /** Forget the pass, so the next decision re-measures. */
  reset(): void {
    this.pass = undefined;
    this.active = false;
  }

  /** Conversation's width in the last measured pass, in terminal columns. */
  get chatWidth(): number {
    return this.pass?.chatWidth ?? MIN_CHAT;
  }

  /** Whether the last measured pass showed the split. */
  get shown(): boolean {
    return this.pass?.fits ?? false;
  }

  private measure(dock: VStack, viewport: Viewport): Fit {
    const rows = viewport.height - dock.render(viewport.width).length;
    const wide = viewport.width >= MIN_CHAT + MIN_ACTIVITY + 1;
    const deep = rows >= (this.active ? DEEP_ENOUGH - HYSTERESIS : DEEP_ENOUGH);
    return { fits: wide && deep, chatWidth: Math.max(MIN_CHAT, Math.round((viewport.width - 1) * CHAT_RATIO)) };
  }
}
