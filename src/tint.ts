import { colorToOklch, mixColors, oklchColor, type Color } from "@earendil-works/pi-tui";

/**
 * How far a band's lightness moves from the surface it is painted on, in OKLCH
 * lightness units: at least enough to see, at most enough to stay behind text.
 */
const MIN_STEP = 0.07;
const MAX_STEP = 0.22;

/** How much of the way from the surface to the text this colour is on is taken when the gap allows it. */
const STEP_OF_GAP = 0.3;

/** How much of the text's own colour a band keeps: a tint, not a panel. */
const CHROMA_OF_TEXT = 0.35;

/**
 * The colour to band a row with, so that a mark reads as a marked line.
 *
 * A fixed blend of the mark's colour into a surface does not work: a theme that
 * declares no panel colour at all resolves its background tokens to the terminal's
 * own background, so the blend lands on that background and the mark is invisible.
 * What carries instead is a step in lightness, taken from the surface toward the
 * mark's own lightness, in the mark's own hue and a fraction of its colour.
 *
 * A dark surface therefore gets a band lighter than itself and a light surface a
 * band darker, which is what makes the row read as marked on either.
 */
export function bandTint(mark: Color, surface: Color): Color {
  const ink = colorToOklch(mark);
  const base = colorToOklch(surface);
  const gap = ink.l - base.l;
  // No room to step: fade the two together, so the band is at least of the row.
  if (Math.abs(gap) < 1e-3) return mixColors(mark, surface, 1 - CHROMA_OF_TEXT);
  const size = Math.min(MAX_STEP, Math.max(MIN_STEP, Math.abs(gap) * STEP_OF_GAP));
  const lightness = Math.min(1, Math.max(0, base.l + Math.sign(gap) * size));
  return oklchColor(lightness, ink.c * CHROMA_OF_TEXT, ink.h);
}
