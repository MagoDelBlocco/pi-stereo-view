import { MouseRegion, Text, type Component, type TuiMouseEvent } from "@earendil-works/pi-tui";

/** What a collapsed thought reads as, here and in Pi's own hidden rendering. */
export const THOUGHT = "Thought";

/** How the collapsed line is painted. */
export type ThoughtStyle = (text: string) => string;

/** An assistant content part, as far as thinking is concerned. */
export interface Part {
  type: string;
  thinking?: string;
}

const nameOf = (component: Component): string => component.constructor.name;

/**
 * Whether each thinking run of a message has ended.
 *
 * A run has ended once the model has asked for a tool: the thought produced that
 * request, so it is no longer being thought. A finished message ends every run it
 * holds, whether or not a tool followed, or a reader would be left with old
 * reasoning spread across the screen while everything beside it is folded.
 * While a message is still streaming, an open run is still arriving.
 */
export function runsEnded(content: readonly Part[], settled: boolean): boolean[] {
  const ended: boolean[] = [];
  for (let index = 0; index < content.length; index++) {
    const part = content[index];
    if (part.type !== "thinking" || !part.thinking?.trim()) continue;
    let next = index + 1;
    while (content[next]?.type === "thinking") next++;
    const followed = content.slice(next).some(following => following.type === "toolCall");
    ended.push(settled || followed);
    index = next - 1;
  }
  return ended;
}

/** The thinking text Pi draws inside its own region, or nothing if it is folded. */
function thinkingText(region: Component): Component | undefined {
  if (nameOf(region) !== "MouseRegion") return undefined;
  const inner = (region as unknown as { child?: Component }).child;
  return inner && nameOf(inner) === "Markdown" ? inner : undefined;
}

/**
 * Finished thoughts, folded to one line.
 *
 * Nothing in Pi is edited: where a thought has ended, this column projects its
 * own line in place of the text. A click opens the thought, and it stays open, so
 * a reader who wants the reasoning can always have it.
 */
export class Thoughts {
  /** Runs opened by hand, which stay open however much the model moves on. */
  private readonly opened = new WeakMap<Component, Set<number>>();
  /** The folded line, per message and run, so re-renders reuse it. */
  private readonly folded = new WeakMap<Component, Map<number, Component>>();

  constructor(
    private readonly style: ThoughtStyle,
    private readonly repaint: () => void,
  ) {}

  /**
   * The region to project for one thinking run of a message.
   *
   * A region holding no thinking text is left as it is: that is Pi folding the
   * thought for its own reasons, and its label is already this one.
   */
  view(message: Component, run: number, ended: boolean, region: Component): Component {
    if (!ended || !thinkingText(region) || this.opened.get(message)?.has(run)) return region;
    return this.line(message, run);
  }

  /** The folded line for one run, made once and reused across renders. */
  private line(message: Component, run: number): Component {
    const lines = this.folded.get(message) ?? new Map<number, Component>();
    const held = lines.get(run);
    if (held) return held;
    const line = new MouseRegion(this.label(message), event => this.click(message, run, event));
    this.folded.set(message, lines.set(run, line));
    return line;
  }

  /** One line of text, painted as Pi paints its hidden thinking. */
  private label(message: Component): Component {
    const pad = (message as unknown as { outputPad?: number }).outputPad ?? 1;
    return new Text(this.style(THOUGHT), pad, 0);
  }

  /** A click on the folded line opens that thought and nothing else. */
  private click(message: Component, run: number, event: TuiMouseEvent): { handled: true } | undefined {
    if (event.type !== "click" || event.button !== "left") return undefined;
    const opened = this.opened.get(message) ?? new Set<number>();
    opened.add(run);
    this.opened.set(message, opened);
    this.repaint();
    return { handled: true };
  }
}
