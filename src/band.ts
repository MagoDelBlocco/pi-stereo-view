import { Text, type Component } from "@earendil-works/pi-tui";

/** How a rail row's text is painted. */
export type RowStyle = (text: string) => string;

/**
 * How a rail row's band is painted, across the whole width.
 *
 * This is the same shape Pi uses for a message panel's background, and Pi's
 * `Text` applies it to the line and to the spaces that pad it out to width.
 */
export type BandStyle = (text: string) => string;

/**
 * One banded rail row, with a blank line above and below it.
 *
 * A rail row pressed against the block above it reads as part of that block, and
 * one pressed against what follows reads as that block's heading, so a rail row
 * keeps room of its own on both sides. The colour is read when the row renders,
 * not when it is built: Pi calls invalidate on a theme change, and a row that kept
 * the colours it was born with would outlive them.
 *
 * The band, when there is one, is painted across the full width of the column,
 * including the blank space the text is padded out with, so the row reads as a
 * marked line and not as a word with a smudge behind it. The room above and below
 * is left bare: a band that ran into it would be a panel three rows tall, and the
 * row would stop being the one line that carries the mark.
 */
export class BandRow implements Component {
  private text: Text | undefined;
  private paintedText: string | undefined;
  private paintedBand: string | undefined;

  constructor(
    private readonly label: string,
    private readonly style: RowStyle,
    private readonly band: BandStyle | undefined,
  ) {}

  render(width: number): string[] {
    const styled = this.style(this.label);
    // The band is part of what has been painted. A theme swap could change the
    // band alone, and a row keyed on its text alone would keep the old colour.
    const band = this.band ? this.band("") : "";
    if (styled !== this.paintedText || band !== this.paintedBand) {
      this.text = new Text(styled, 1, 0, this.band);
      this.paintedText = styled;
      this.paintedBand = band;
    }
    return ["", ...(this.text?.render(width) ?? [styled]), ""];
  }

  invalidate(): void {
    this.text = undefined;
    this.paintedText = undefined;
    this.paintedBand = undefined;
  }
}
