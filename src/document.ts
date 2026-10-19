import { Container, type Component } from "@earendil-works/pi-tui";
import { Rail, type Stamp } from "./clock.js";
import { Handback } from "./handback.js";
import { runsEnded, type Part, type Thoughts } from "./thoughts.js";

/** Which column a block belongs to. */
export type Pane = "chat" | "activity";

const nameOf = (component: Component): string => component.constructor.name;

/**
 * Blocks that are the conversation itself: what the user said, what the model
 * answered, the images shown, and the summaries that replace older talk.
 */
const CONVERSATION = new Set([
  "UserMessageComponent",
  "SkillInvocationMessageComponent",
  "CompactionSummaryMessageComponent",
  "Image",
]);

/**
 * Blocks in the message list that belong to neither side: the room Pi leaves
 * between blocks, and its own state notices such as `Tool output: expanded`.
 *
 * They open no part, so no handback row is placed above them: a mark over the
 * room at the head of a column would close nothing.
 */
const NO_PART = new Set(["Spacer", "ThemedText"]);

/**
 * Blocks the user brings to the transcript: what they typed, the skill they
 * invoked, and the shell command they ran beside the conversation with `!`.
 *
 * The agent's part ends where one of these begins, so these are the boundaries a
 * handback row is placed above.
 */
const USER_SIDE = new Set(["UserMessageComponent", "SkillInvocationMessageComponent", "BashExecutionComponent"]);

/** Assistant content parts follow the same rule: prose is talk, the rest is work. */
const CONVERSATION_PARTS = new Set(["Markdown"]);

/**
 * Blocks that are the agent's work. Anything unrecognised lands in Activity as
 * well, so a future Pi component can be misfiled but never becomes invisible.
 */
function paneOf(component: Component): Pane {
  return CONVERSATION.has(nameOf(component)) ? "chat" : "activity";
}

function partPane(component: Component): Pane {
  return CONVERSATION_PARTS.has(nameOf(component)) ? "chat" : "activity";
}

/** Pi's assistant component; its only child is the content container. */
interface Assistant extends Container {
  contentContainer: Container;
  hasToolCalls: boolean;
  lastMessage?: { content: readonly Part[]; timestamp?: number };
  isStreaming?: boolean;
}

function asAssistant(component: Component): Assistant | undefined {
  if (nameOf(component) !== "AssistantMessageComponent") return undefined;
  const native = component as unknown as Assistant;
  return Array.isArray(native.contentContainer?.children) ? native : undefined;
}

/** The time Pi persisted on an assistant message: the moment its answer began. */
function timeOf(component: Component): number | undefined {
  const at = asAssistant(component)?.lastMessage?.timestamp;
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
}

/** The nearest timed message, walking outward in one direction. */
function nearestTime(children: Component[], index: number, step: number): number | undefined {
  for (let at = index + step; at >= 0 && at < children.length; at += step) {
    const time = timeOf(children[at]);
    if (time !== undefined) return time;
  }
  return undefined;
}

/**
 * When one block happened, or nothing when the screen cannot say.
 *
 * An assistant message carries its own moment: when its answer was asked for. Work
 * takes the moment of the last message before it, being that message's work. A
 * block with no message before it is left undated: guessing from a later message
 * would print a clock beside the one that message prints itself, and two rows for
 * one moment reads as a mistake even when the moment is the same.
 */
function stampOf(children: Component[], index: number): Stamp | undefined {
  const at = timeOf(children[index]) ?? nearestTime(children, index, -1);
  return at === undefined ? undefined : { kind: "stated", at };
}

/**
 * The children of one assistant message that belong to this pane. A spacer
 * keeps the spacing of the block it precedes, and never leads a pane.
 *
 * Thinking regions are numbered in the order the message thought them, so a
 * finished one can be folded to a line while the rest stays as Pi drew it.
 */
function assistantParts(native: Assistant, pane: Pane, thoughts: Thoughts): Component[] {
  const ended = runsEnded(native.lastMessage?.content ?? [], native.isStreaming === false);
  const parts: Component[] = [];
  let pending: Component[] = [];
  let thinking = 0;
  for (const component of native.contentContainer.children) {
    if (nameOf(component) === "Spacer") {
      pending.push(component);
      continue;
    }
    const region = nameOf(component) === "MouseRegion" ? thinking++ : -1;
    const shown = region < 0 ? component : thoughts.view(native, region, ended[region], component);
    if (partPane(shown) === pane) parts.push(...(parts.length ? pending : []), shown);
    pending = [];
  }
  return parts;
}

/** Whether two child lists are the same components in the same order. */
function sameChildren(children: Component[], parts: Component[]): boolean {
  return children.length === parts.length && parts.every((part, index) => part === children[index]);
}

/**
 * The detached projection of a native assistant message for one pane.
 *
 * `Object.create` yields an object whose prototype is the native component, so
 * Pi's own `render` and its shell integration markers apply to the selected
 * children alone. The native component is never mutated, and both panes can
 * project the same message with different children.
 */
function createAssistantView(native: Assistant, parts: Component[]): Assistant {
  const view = Object.create(native) as Assistant;
  const content = new Container();
  view.children = [content];
  view.contentContainer = content;
  view.hasToolCalls = native.hasToolCalls;
  content.children = parts;
  return view;
}

/** Move a projection onto the assistant content this pane now shows. */
function updateAssistantView(view: Assistant, native: Assistant, parts: Component[]): void {
  if (view.hasToolCalls !== native.hasToolCalls) view.hasToolCalls = native.hasToolCalls;
  if (!sameChildren(view.contentContainer.children, parts)) view.contentContainer.children = parts;
}

/**
 * The blocks above Pi's message list: its own opening words, and what it loaded.
 * A reader meets them as the start of the conversation, so they keep that column.
 */
function chromeOf(source: Container): Component[] {
  return source.children.slice(0, 2);
}

/** The message list: the third child of Pi's history document. */
function messagesOf(source: Container): Component[] {
  return (source.children[2] as Container).children;
}

/**
 * Projects Pi's live history document into one column.
 *
 * The tree is read on every render, so streaming, tool expansion, thinking
 * toggles, width and theme changes reach the panels through Pi's own
 * components. Projections of assistant messages are reused across renders and
 * refreshed in place, so Pi's components keep their own render caches.
 */
export class NativeDocument extends Container {
  private readonly views = new WeakMap<Assistant, Assistant>();
  private mark: Component | undefined;

  constructor(
    private readonly source: Container,
    private readonly pane: Pane,
    private readonly thoughts: Thoughts,
    private readonly rail: Rail,
    private readonly handback: Handback,
  ) {
    super();
  }

  override render(width: number): string[] {
    this.children = this.project();
    return super.render(width);
  }

  private project(): Component[] {
    const children = messagesOf(this.source);
    this.rail.begin();
    const result: Component[] = this.pane === "chat" ? chromeOf(this.source) : [];
    // Whether this column has shown work the handback row could close. A column
    // with nothing of its own at a boundary gets no row there, so a mark never
    // floats above blank space.
    let worked = false;
    children.forEach((component, index) => {
      const named = nameOf(component);
      const handoff = USER_SIDE.has(named);
      if (handoff) {
        this.pushHandback(result, worked);
        worked = false;
      }
      const shown = result.length;
      this.route(result, component, () => stampOf(children, index));
      if (!handoff && !NO_PART.has(named) && result.length > shown) worked = true;
    });
    // Where the run settled, the end of the column is where the agent ended its part.
    if (this.handback.returned) this.pushHandback(result, worked);
    return result;
  }

  /** The row marking where the agent ended its part, when this column has work to close. */
  private pushHandback(result: Component[], worked: boolean): void {
    if (!worked) return;
    // Held once built, so the same component stands before the reader each frame.
    result.push((this.mark ??= this.handback.row()));
  }

  private route(result: Component[], component: Component, moment: () => Stamp | undefined): void {
    if (nameOf(component) === "Spacer") {
      if (result.length) result.push(component);
      return;
    }
    const native = asAssistant(component);
    if (native) {
      const view = this.viewOf(native, this.pane);
      if (!view) return;
      // A message always opens with a row: its own moment, or the admission that it has none.
      this.pushClock(result, moment() ?? { kind: "unknown" });
      result.push(view);
      return;
    }
    if (paneOf(component) !== this.pane) return;
    // Only work needs a row of its own; conversation is timed by its answers.
    const work = moment();
    if (this.pane === "activity" && work) this.pushClock(result, work);
    result.push(component);
  }

  /** The projection of one assistant message for this pane, or nothing to show. */
  private viewOf(native: Assistant, pane: Pane): Component | undefined {
    const parts = assistantParts(native, pane, this.thoughts);
    if (!parts.length) return undefined;
    let view = this.views.get(native);
    if (view) updateAssistantView(view, native, parts);
    else {
      view = createAssistantView(native, parts);
      this.views.set(native, view);
    }
    return view;
  }

  /** The clock row above a block, when it is not the moment already on screen. */
  private pushClock(result: Component[], stamp: Stamp): void {
    const line = this.rail.line(stamp);
    if (line) result.push(line);
  }
}
