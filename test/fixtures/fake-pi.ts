import { Container, MouseRegion, Spacer, Text, type Component } from "@earendil-works/pi-tui";
import { Rail } from "../../src/clock.ts";
import { Handback } from "../../src/handback.ts";
import { type Part, Thoughts } from "../../src/thoughts.ts";

/** Stand-ins named exactly as Pi's components, so the routing rules are exercised. */
export class UserMessageComponent extends Container {}
export class AssistantMessageComponent extends Container {
  contentContainer = new Container();
  hasToolCalls = false;
  isStreaming = true;
  lastMessage: { content: Part[]; timestamp?: number } = { content: [] };
}
export class ToolExecutionComponent extends Container {}
export class BashExecutionComponent extends Container {}

/**
 * Pi's prose part. Named as Pi names it, because that is what the routing rule
 * reads; renders as plain text so no terminal theme is needed in a unit test.
 */
class Markdown extends Text {}

/** A block whose rendered text identifies it in an assertion. */
export const marker = (label: string): Markdown => new Markdown(label, 0, 0);

/** A block of the given Pi component class, carrying that identifying text. */
export function block<T extends Container>(Kind: new () => T, prose: string): T {
  const component = new Kind();
  component.addChild(marker(prose));
  return component;
}

export const userMessage = (prose: string): UserMessageComponent => block(UserMessageComponent, prose);
export const toolExecution = (prose: string): ToolExecutionComponent => block(ToolExecutionComponent, prose);

/** Pi's own state notice, named as Pi names it: neither side's part. */
class ThemedText extends Text {}

/** A notice Pi puts in the message list, such as `Tool output: expanded`. */
export const notice = (prose: string): ThemedText => new ThemedText(prose, 0, 0);

/** The room Pi leaves between blocks of the message list. */
export const spacer = (): Spacer => new Spacer(1);

/** A shell block run beside the conversation, as Pi renders `! command`. */
export const bashExecution = (prose: string): BashExecutionComponent => block(BashExecutionComponent, prose);

/** The content Pi was given for these parts, which is what folding reads. */
function partsOf(thinking: string | undefined, prose: string | undefined, thoughtOver: boolean): Part[] {
  const parts: Part[] = [];
  if (thinking) parts.push({ type: "thinking", thinking });
  if (prose) parts.push({ type: "text" });
  if (thoughtOver) parts.push({ type: "toolCall" });
  return parts;
}

/**
 * An assistant message as Pi renders it: spacing, then thinking in a region of
 * its own, then prose. `thoughtOver` says whether a tool call followed, and
 * `streaming` whether the message is still arriving.
 */
export function assistant(prose: string, thinking?: string, thoughtOver = false, streaming = true): AssistantMessageComponent {
  const message = new AssistantMessageComponent();
  if (prose || thinking) message.contentContainer.addChild(new Spacer(1));
  if (thinking) message.contentContainer.addChild(new MouseRegion(marker(thinking), () => undefined));
  if (prose) message.contentContainer.addChild(marker(prose));
  message.isStreaming = streaming;
  message.lastMessage = { content: partsOf(thinking, prose, thoughtOver) };
  return message;
}

/** Rebuilds an assistant message in place, as Pi's own updateContent does. */
export function rebuild(message: AssistantMessageComponent, prose: string, thinking?: string): void {
  const over = message.lastMessage.content.some(part => part.type === "toolCall");
  const rebuilt = assistant(prose, thinking, over, message.isStreaming);
  message.lastMessage = rebuilt.lastMessage;
  message.contentContainer.clear();
  for (const child of rebuilt.contentContainer.children) message.contentContainer.addChild(child);
}

/** Pi's history document: two chrome containers, then the message list. */
export function documentWith(messages: Component[]): Container {
  const document = new Container();
  document.addChild(new Container());
  document.addChild(new Container());
  const chat = new Container();
  for (const message of messages) chat.addChild(message);
  document.addChild(chat);
  return document;
}

/** Folding that adds no theme and asks for no redraw: tests read rendered text. */
export const idleThoughts = (): Thoughts => new Thoughts(text => text, () => {});

/** A column's clock rows, unpainted, so tests can read the label itself. */
export const idleRail = (): Rail => new Rail(text => text);

/**
 * A handback that says the agent still holds the screen, and paints nothing.
 *
 * Tests that mark where the agent ended their part build one of their own.
 */
export const idleHandback = (): Handback => new Handback(() => false, text => text, undefined, () => {});

/**
 * A local wall-clock instant.
 *
 * Clock labels are local, so an instant built from local fields reads the same
 * on every machine.
 */
export const at = (hour: number, minute: number, second: number): number =>
  new Date(2026, 9, 18, hour, minute, second).getTime();

/** Stamps an assistant message with the time Pi would have persisted for it. */
export function timed<T extends AssistantMessageComponent>(message: T, when: number): T {
  message.lastMessage.timestamp = when;
  return message;
}
