import { stripTerminalSequences } from "@earendil-works/pi-tui";

/** A frame with all terminal styling removed. */
export const plain = (frame: string[]): string[] => frame.map(line => stripTerminalSequences(line));

/** Divider must span at least this many rows; anything shorter is box drawing. */
const MIN_DIVIDER_ROWS = 10;

/** Longest unbroken vertical run of the divider glyph in one column. */
function verticalRun(frame: string[], column: number): number {
  let longest = 0;
  let run = 0;
  for (const line of plain(frame)) {
    run = line[column] === "│" ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** Columns that draw the divider glyph somewhere. */
function candidateColumns(frame: string[]): number[] {
  const columns = new Set<number>();
  for (const line of plain(frame)) {
    for (const match of line.matchAll(/│/g)) columns.add(match.index);
  }
  return [...columns];
}

/**
 * The panel divider: the column whose vertical rule is longest. Box borders
 * inside tool output are short by comparison, so they cannot win here.
 */
export function dividerColumn(frame: string[]): number {
  const ranked = candidateColumns(frame)
    .map(column => ({ column, depth: verticalRun(frame, column) }))
    .filter(candidate => candidate.depth >= MIN_DIVIDER_ROWS)
    .sort((a, b) => b.depth - a.depth);
  return ranked[0]?.column ?? -1;
}

/** Width of the longest unbroken horizontal rule on one row. */
function ruleWidth(line: string): number {
  let longest = 0;
  for (const match of line.matchAll(/─+/g)) longest = Math.max(longest, match[0].length);
  return longest;
}

/** Width of the longest unbroken horizontal rule in the frame. */
export const longestRule = (frame: string[]): number => Math.max(0, ...plain(frame).map(ruleWidth));

/**
 * The rows above the input dock. The dock's rule spans the terminal, so it is
 * the widest rule in the frame and a box inside a block cannot be mistaken for it.
 */
export function historyRows(frame: string[]): string[] {
  const rows = plain(frame);
  const widest = longestRule(rows);
  const dock = rows.findIndex(line => ruleWidth(line) >= widest - 1);
  return dock < 0 ? rows : rows.slice(0, dock);
}
