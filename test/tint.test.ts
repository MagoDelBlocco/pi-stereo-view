import { colorToOklch, indexedColor, oklchColor, rgbColor } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { bandTint } from "../src/tint.ts";

const BLACK = rgbColor(0, 0, 0);
const WHITE = rgbColor(255, 255, 255);
/** The violet a clock is written in. */
const VIOLET = oklchColor(0.55, 0.2, 300);

const lightness = (color: ReturnType<typeof bandTint>): number => colorToOklch(color).l;

describe("the band behind a mark", () => {
  test("lifts off a dark surface, in the mark's own hue", () => {
    const band = bandTint(VIOLET, BLACK);
    expect(lightness(band), "a band on black has to be lighter than black").toBeGreaterThan(0);
    expect(colorToOklch(band).h).toBeCloseTo(colorToOklch(VIOLET).h, 5);
  });

  test("sits down on a light surface", () => {
    const band = bandTint(VIOLET, WHITE);
    expect(lightness(band), "a band on white has to be darker than white").toBeLessThan(1);
    expect(colorToOklch(band).h).toBeCloseTo(colorToOklch(VIOLET).h, 5);
  });

  test("is visible on a surface the theme resolved to its own background", () => {
    // A theme that declares no panel colour resolves every background token to
    // the terminal's background, so blending the mark into it lands on nothing.
    const band = bandTint(indexedColor(5), BLACK);
    expect(Math.abs(lightness(band) - lightness(BLACK)), "the band must not vanish into the surface")
      .toBeGreaterThanOrEqual(0.05);
  });

  test("stays a tint, not a panel", () => {
    const band = bandTint(VIOLET, BLACK);
    const ink = colorToOklch(VIOLET).c;
    expect(colorToOklch(band).c, "less coloured than the mark it is banded from").toBeLessThan(ink);
    expect(colorToOklch(band).c, "but still the mark's colour").toBeGreaterThan(0);
  });

  test("steps no further than a band should, however far the mark is", () => {
    const far = oklchColor(1, 0.3, 300);
    expect(lightness(bandTint(far, BLACK)), "a near-white mark still bands softly").toBeLessThanOrEqual(0.25);
  });

  test("keeps to lightness the terminal can hold", () => {
    for (const surface of [BLACK, WHITE, oklchColor(0.98, 0.01, 200), oklchColor(0.02, 0.01, 200)]) {
      const band = bandTint(VIOLET, surface);
      const { l, c } = colorToOklch(band);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(l).toBeLessThanOrEqual(1);
      expect(c).toBeGreaterThanOrEqual(0);
    }
  });

  test("has an answer when the mark and the surface are equally light", () => {
    const flat = oklchColor(0.5, 0.02, 120);
    const band = bandTint(oklchColor(0.5, 0.2, 300), flat);
    expect(colorToOklch(band).l, "no lightness step was available").toBeCloseTo(0.5, 5);
    expect(colorToOklch(band).c, "so the band is told apart by colour alone").toBeGreaterThan(colorToOklch(flat).c);
  });
});
