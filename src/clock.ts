import { Text, type Component } from "@earendil-works/pi-tui";

/**
 * When a block happened, and how firmly that is known.
 *
 * stated  the moment the transcript holds for this block, or for the message it belongs to.
 * unknown a message that carries no moment at all.
 */
export type Stamp = { kind: "stated" | "unknown"; at?: number };

/** How a clock row is painted. */
export type ClockStyle = (text: string) => string;

/**
 * How the band behind a clock row is painted, across the whole width.
 *
 * This is the same shape Pi uses for a message panel's background, and Pi's
 * `Text` applies it to the line and to the spaces that pad it out to width.
 */
export type ClockBandStyle = (text: string) => string;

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
 * One clock row, with a blank line above and below it.
 *
 * A clock pressed against the message above it reads as part of that message, and
 * one pressed against what follows reads as that block's heading, so the row that
 * begins a moment keeps room of its own on both sides. The colour is read when the
 * row renders, not when it is built: Pi calls invalidate on a theme change, and a
 * clock that kept the colour it was born with would outlive it.
 *
 * The band, when there is one, is painted across the full width of the column,
 * including the blank space the clock is padded out with, so the row reads as a
 * marked line and not as a word with a smudge behind it. The room above and below
 * is left bare: a band that ran into it would be a panel three rows tall, and the
 * moment would stop being the one row that carries it.
 */
class ClockRow implements Component {
  private text: Text | undefined;
  private painted: string | undefined;

  constructor(
    private readonly label: string,
    private readonly style: ClockStyle,
    private readonly band: ClockBandStyle | undefined,
  ) {}

  render(width: number): string[] {
    const styled = this.style(this.label);
    // The band belongs to what has been painted. A theme swap could change the
    // band alone, and a row keyed on its text alone would keep the old colour.
    const painted = this.band ? `${this.band("")}\u0000${styled}` : styled;
    if (painted !== this.painted) {
      this.text = new Text(styled, 1, 0, this.band);
      this.painted = painted;
    }
    return ["", ...(this.text?.render(width) ?? [styled]), ""];
  }

  invalidate(): void {
    this.text = undefined;
    this.painted = undefined;
  }
}

/**
 * Clock rows, one per moment the column moves on to.
 *
 * A turn's answer and the work it asked for share one moment, and two answers can
 * even fall in the same second, so a row is skipped when it reads like the row
 * above it. Without that a turn of several tool calls prints the same clock three
 * times and the column reads as a timetable.
 */
export class Rail {
  private readonly lines = new Map<string, ClockRow>();
  private shown: string | undefined;

  constructor(
    private readonly style: ClockStyle,
    private readonly band?: ClockBandStyle,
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
    const line = new ClockRow(label, this.style, this.band);
    this.lines.set(label, line);
    return line;
  }
}
