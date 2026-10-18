import type { Sample } from "./timings.ts";

/** Middle of the samples: machines vary, a median does not pretend otherwise. */
export const median = (values: number[]): number =>
  values.length ? values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0;

/** A median with the spread it came from, so a noisy run is visible. */
export const reading = (values: number[]): string =>
  values.length
    ? `${median(values).toFixed(2)} [${Math.min(...values).toFixed(1)}-${Math.max(...values).toFixed(1)}]`
    : "-";

export const ratio = (ours: number[], theirs: number[]): string =>
  (median(ours) / Math.max(median(theirs), 0.01)).toFixed(2);

export interface Workload {
  messages: number;
  content: number;
  width: number;
}

/**
 * Prints the measured cost.
 *
 * Only figures a user pays for: a full redraw through Pi's renderer, and a pass
 * with every cache dropped. Composing a root on its own is left out on purpose —
 * outside a layout pass a scroll view returns its whole scrollback, so that figure
 * counts 300 rows where a frame shows thirty.
 */
export function report(work: Workload, split: Sample, native: Sample): void {
  const line = (name: string, ours: string, theirs: string, times: string): void => {
    process.stdout.write(`${name.padEnd(24)}${ours.padStart(13)}${theirs.padStart(13)}${times.padStart(9)}\n`);
  };
  process.stdout.write(`\nlong session: ${work.messages} blocks, ${work.content} content rows, ${work.width} columns\n`);
  line("", "this extension", "Pi alone", "ratio");
  line("full redraw (ms)", reading(split.frame), reading(native.frame), ratio(split.frame, native.frame));
  line("all caches dropped (ms)", reading(split.cold), reading(native.cold), ratio(split.cold, native.cold));
  process.stdout.write(
    "\nPi's own steady frame is a cache hit; this extension reads the tree each frame so that\n" +
    "nothing can go stale. The left column is therefore the cost of a redraw, not a slower\n" +
    "fast path. The extension mounts once per session and reads, never writes, so the figures\n" +
    "are the whole cost.\n",
  );
}
