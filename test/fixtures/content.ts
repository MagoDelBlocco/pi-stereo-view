import { visibleWidth } from "@earendil-works/pi-tui";
import { plain, historyRows } from "./frames.ts";

/** Which side of the divider a measurement is taken from. */
export type Side = "left" | "right";

/** Start and length of the longest run of rows drawing the glyph at this column. */
function longestRun(rows: string[], column: number): { start: number; length: number } {
  let best = { start: 0, length: 0 };
  let start = -1;
  rows.forEach((line, index) => {
    if (line[column] !== "│") {
      start = -1;
      return;
    }
    start = start < 0 ? index : start;
    if (index - start + 1 > best.length) best = { start, length: index - start + 1 };
  });
  return best;
}

/**
 * The rows a column occupies: the longest run of the divider above the dock.
 *
 * Two guards, because each alone is fooled: the dock's border also draws the
 * divider glyph, and so does a box inside a block. Cutting at the dock's rule
 * removes the first, and taking the longest run outlasts the second.
 */
function paneRows(frame: string[], divider: number): string[] {
  const rows = historyRows(frame);
  const run = longestRun(rows, divider);
  return rows.slice(run.start, run.start + run.length);
}

/**
 * Whether two frames show the same column.
 *
 * Pi paints a "jump to latest message" hint over whichever column is focused and
 * away from its end, overwriting whatever row it lands on, and the row moves
 * between columns when the focus does. A row carrying the hint in either frame is
 * therefore not comparable, and is skipped rather than compared.
 */
export function sameBody(before: string[], after: string[], divider: number, keep: Side): boolean {
  const was = sideOf(before, divider, keep);
  const now = sideOf(after, divider, keep);
  if (was.length !== now.length) return false;
  return was.every((row, index) => carried(row) || carried(now[index]) || row === now[index]);
}

/** Whether this row is Pi's hint rather than the column's own content. */
const carried = (row: string): boolean => row.includes("Jump to latest message");

/** What a column shows, row by row. */
export function sideOf(frame: string[], divider: number, keep: Side): string[] {
  return paneRows(frame, divider).map(line => (keep === "left" ? line.slice(0, divider) : line.slice(divider + 1)));
}

/**
 * The numbers of marked rows a column shows, top to bottom.
 *
 * Content identity rather than pixels, which is what a scroll claim needs.
 */
export function visibleMarks(frame: string[], divider: number, keep: Side, marker: string): number[] {
  const pattern = new RegExp(`${marker} (\\d+)`);
  const found: number[] = [];
  for (const line of sideOf(frame, divider, keep)) {
    const match = pattern.exec(line);
    if (match) found.push(Number(match[1]));
  }
  return found;
}

/**
 * Which side of the divider a marker sits on.
 *
 * A marker that is not on screen is a failure, never a side: treating absence as
 * "left of everything" is how a test passes while the feature is broken.
 */
export function columnOf(frame: string[], marker: string, divider: number): "left" | "right" {
  const column = markerColumn(frame, marker);
  if (column < 0) throw new Error(`Marker ${marker} is not on screen`);
  if (column === divider) throw new Error(`Marker ${marker} sits on the divider at column ${divider}`);
  return column < divider ? "left" : "right";
}

/** The screen column where a marker starts, or -1 when it is not on screen. */
export function markerColumn(frame: string[], marker: string): number {
  for (const line of plain(frame)) {
    const index = line.indexOf(marker);
    if (index >= 0) return visibleWidth(line.slice(0, index));
  }
  return -1;
}
