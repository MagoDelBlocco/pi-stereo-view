import type { Component } from "@earendil-works/pi-tui";
import { BandRow, type BandStyle, type RowStyle } from "./band.js";

/**
 * When a block happened, and how firmly that is known.
 *
 * stated  the moment the transcript holds for this block, or for the message it belongs to.
 * unknown a message that carries no moment at all.
 */
export type Stamp = { kind: "stated" | "unknown"; at?: number };

/** What a block with no time reads as. */
export const NO_TIME = "--:--:--";

const two = (value: number): string => String(value).padStart(2, "0");

/** Local wall clock, to the second. */
export function format(at: number): string {
  const when = new Date(at);
  return `${two(when.getHours())}:${two(when.getMinutes())}:${two(when.getSeconds())}`;
}

/** The text of one clock row. */
export function stampLabel(stamp: Stamp): string {
  return stamp.at === undefined ? NO_TIME : format(stamp.at);
}

/**
 * Clock rows, one per moment the column moves on to.
 *
 * A turn's answer and the work it asked for share one moment, and two answers can
 * even fall in the same second, so a row is skipped when it reads like the row
 * above it. Without that a turn of several tool calls prints the same clock three
 * times and the column reads as a timetable.
 *
 * A row is held once built, so the same component is put before the reader each
 * frame and Pi's own render cache keeps working.
 */
export class Rail {
  private readonly lines = new Map<string, Component>();
  private shown: string | undefined;

  constructor(
    private readonly style: RowStyle,
    private readonly band?: BandStyle,
  ) {}

  /** Starts a pass, so the first block of a column always gets its clock. */
  begin(): void {
    this.shown = undefined;
  }

  /** The clock row for a moment, or nothing when it reads like the one above. */
  line(stamp: Stamp): Component | undefined {
    const label = stampLabel(stamp);
    if (label === this.shown) return undefined;
    this.shown = label;
    const held = this.lines.get(label);
    if (held) return held;
    const line = new BandRow(label, this.style, this.band);
    this.lines.set(label, line);
    return line;
  }
}
