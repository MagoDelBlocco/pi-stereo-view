import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text, type Component, type TUI } from "@earendil-works/pi-tui";

type Host = TUI & { layoutRoot?: Component; getScreenLines(): string[] };
type Loose = Record<string, unknown> & { constructor?: { name?: string } };

const nameOf = (value: unknown): string =>
  ((value as Loose)?.constructor?.name ?? typeof value) as string;

const scalarGroups = [
  { keys: ["text", "command", "toolName", "toolCallId", "customType", "scrollbar"], is: (value: unknown) => typeof value === "string" },
  { keys: ["expanded", "hideThinkingBlock", "hasToolCalls", "isPartial", "stale", "isError"], is: (value: unknown) => typeof value === "boolean" },
  { keys: ["args", "result", "outputLines", "entry"], is: (value: unknown) => value !== undefined },
];

/** Copy the scalar fields that identify what a component renders. */
function scalarFields(node: Loose): Record<string, unknown> {
  const info: Record<string, unknown> = {};
  for (const group of scalarGroups) {
    for (const key of group.keys) if (group.is(node[key])) info[key] = node[key];
  }
  return info;
}

/** Summarise the message a component displays, without copying its content. */
function messageField(node: Loose): Record<string, unknown> | undefined {
  const message = (node.lastMessage ?? node.message) as Loose | undefined;
  if (!message || typeof message !== "object") return undefined;
  const content = message.content;
  return {
    role: message.role,
    blocks: Array.isArray(content) ? content.map(block => (block as Loose)?.type) : typeof content,
    hasTimestamp: typeof message.timestamp === "number",
    summary: typeof message.summary === "string",
  };
}

/** Sub-nodes worth following, in report order. */
function childFields(node: Loose, seen: Set<unknown>): Record<string, unknown> {
  const info: Record<string, unknown> = {};
  for (const key of ["child", "contentContainer"] as const) {
    if (node[key]) info[key] = describe(node[key], seen);
  }
  if (Array.isArray(node.children)) info.children = node.children.map(child => describe(child, seen));
  return info;
}

/** Describe one node and its children, guarded against reference cycles. */
function describe(component: unknown, seen: Set<unknown>): unknown {
  if (!component || typeof component !== "object") return String(component);
  if (seen.has(component)) return { name: nameOf(component), cyclic: true };
  seen.add(component);
  const node = component as Loose;
  return { name: nameOf(component), ...scalarFields(node), ...messageField(node), ...childFields(node, seen) };
}

/** Load a source copy of the extension under test, when one is requested. */
export default function treeProbe(pi: ExtensionAPI): void {
  let host: Host | undefined;
  const walk = async (): Promise<unknown> => {
    host!.requestRender(true);
    await setImmediate();
    return { layoutRoot: describe(host!.layoutRoot, new Set()), screen: host!.getScreenLines() };
  };

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    let finish: () => void = () => {};
    await ctx.ui.custom<void>((tui, _theme, _keys, done) => {
      host = tui as Host;
      finish = done;
      return new Text("", 0, 0);
    }, { overlay: true, overlayOptions: { visible: () => false, nonCapturing: true }, onHandle: () => finish() });
  });

  // The scripted provider emits no thinking blocks; inject one the way an
  // extension would, so the native assistant component receives mixed content.
  pi.on("message_end", event => {
    if (event.message.role !== "assistant") return;
    return {
      message: {
        ...event.message,
        content: [{ type: "thinking", thinking: "PROBE THINKING" }, ...event.message.content],
      },
    };
  });

  pi.on("agent_before_settle", async (_event, ctx) => {
    const file = process.env.STEREO_VIEW_PROBE_FILE ?? path.join(ctx.cwd, "tree-probe.json");
    await writeFile(file, JSON.stringify(await walk(), undefined, 1));
  });
}
