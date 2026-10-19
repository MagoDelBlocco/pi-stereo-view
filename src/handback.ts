import { BandRow, type BandStyle, type RowStyle } from "./band.js";
import type { Component } from "@earendil-works/pi-tui";

/** What the row reads where the agent ended its part. */
export const TURN_COMPLETED = "Agent turn completed";

/**
 * Whether the agent has ended its part and handed the screen back to the user.
 *
 * Two things can say so, and either is enough: Pi's `agent_settled` event, which
 * arrives once a run has fully settled with no retry, compaction or queued
 * continuation left to run, and the runtime's own answer about being idle, which
 * is also true of a session opened on work that finished long ago.
 *
 * A run the user took back, with Escape, is recorded as aborted and no completion
 * is claimed for it, because the part did not end. The next run clears that, and
 * the handback is once again something a run can earn.
 */
export class Handback {
  private settled = false;
  private aborted = false;

  constructor(
    private readonly idle: () => boolean,
    private readonly style: RowStyle,
    private readonly band: BandStyle | undefined,
    private readonly repaint: () => void,
  ) {}

  /** Pi reported the run settled, or that the user took the screen back first. */
  settle(aborted: boolean): void {
    const settled = !aborted;
    if (this.settled === settled && this.aborted === aborted) return;
    this.settled = settled;
    this.aborted = aborted;
    this.repaint();
  }

  /** The agent has the screen again, so any handback on it belongs to the past. */
  resume(): void {
    if (!this.settled && !this.aborted) return;
    this.settled = false;
    this.aborted = false;
    this.repaint();
  }

  /** Whether the end of the transcript is where the agent ended its part. */
  get returned(): boolean {
    return !this.aborted && (this.settled || this.idle());
  }

  /**
   * A row marking the handback.
   *
   * Each column holds its own rather than sharing one, because the two render at
   * different widths and a shared row would throw away its cache on every frame.
   */
  row(): Component {
    return new BandRow(TURN_COMPLETED, this.style, this.band);
  }
}
