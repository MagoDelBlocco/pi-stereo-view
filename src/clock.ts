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
 * One clock row, opening with a blank line.
 *
 * A clock pressed against the message above it reads as part of that message, so
 * the row that begins a moment begins with room of its own. The colour is read
 * when the row renders, not when it is built: Pi calls invalidate on a theme
 * change, and a clock that kept the colour it was born with would outlive it.
 */
class ClockRow implements Component {
  private text: Text | undefined;
  private painted: string | undefined;

  constructor(
    private readonly label: string,
    private readonly style: ClockStyle,
  ) {}

  render(width: number): string[] {
    const styled = this.style(this.label);
    if (styled !== this.painted) {
      this.text = new Text(styled, 1, 0);
      this.painted = styled;
    }
    return ["", ...(this.text?.render(width) ?? [styled])];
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

  constructor(private readonly style: ClockStyle) {}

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
    const line = new ClockRow(label, this.style);
    this.lines.set(label, line);
    return line;
  }
}
