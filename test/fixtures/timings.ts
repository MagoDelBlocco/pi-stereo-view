import type { Component } from "@earendil-works/pi-tui";

/** Timings for one arrangement of the history, in milliseconds. */
export interface Sample {
  frame: number[];
  cold: number[];
}

export const EMPTY: Sample = { frame: [], cold: [] };

export const ms = (fn: () => void): number => {
  const started = performance.now();
  fn();
  return performance.now() - started;
};

export const settle = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

/** Renders twice, so Pi's own caches are engaged before anything is timed. */
export const warm = (root: Component, width: number): void => {
  root.render(width);
  root.render(width);
};

export const coldTimes = (root: Component, width: number): number[] =>
  Array.from({ length: 6 }, () => ms(() => {
    root.invalidate();
    root.render(width);
  }));

export const frameTimes = (render: () => void): number[] =>
  Array.from({ length: 6 }, () => ms(render));

/**
 * Times one arrangement: whole frames through the renderer, then a pass with every
 * cache dropped. The order is the same for both arrangements, so neither is
 * measured against a tree the other left dirty.
 */
export function sample(root: Component, width: number, renderFrame: () => void): Sample {
  warm(root, width);
  return { frame: frameTimes(renderFrame), cold: coldTimes(root, width) };
}
